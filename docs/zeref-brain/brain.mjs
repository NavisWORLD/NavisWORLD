// Loads Zeref's pinned brain into THIS browser and runs it here. No server, no other model.
// Files come only from this site (same origin). Each chunk and the rebuilt ONNX file are checked
// against the sha256 values in manifest.json before use; a mismatch stops everything (no fallback).
// The verified file is kept in Cache Storage, keyed by its sha256, so the next visit skips the download.
import * as ort from './ort/ort.wasm.min.mjs';
export { ort };
import { ZerefTokenizer } from './tokenizer.mjs';
import { reply, resolveConditioningSpec } from './core.mjs?v=fold1';
import { loadRecord } from './qrec.mjs';
import { restoreHebbianFastState, saveHebbianFastState } from './adaptive-state.mjs';

const BASE = new URL('./', import.meta.url);
const CACHE = 'zeref-brain-v1';

ort.env.wasm.wasmPaths = new URL('./ort/', import.meta.url).href;
ort.env.wasm.numThreads = 1; // GitHub Pages cannot send cross-origin isolation headers
ort.env.wasm.proxy = false;

async function sha256Hex(buf) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function readManifest(name = 'manifest.json') {
  const r = await fetch(new URL(name, BASE), { cache: 'no-cache' });
  if (!r.ok) throw new Error('manifest HTTP ' + r.status);
  return r.json();
}

async function cachedModel(man) {
  if (!('caches' in self)) return null;
  try {
    const c = await caches.open(CACHE);
    const hit = await c.match(new URL('zeref-step.onnx?sha256=' + man.onnx.sha256, BASE).href);
    if (!hit) return null;
    // Governor: never materialize the whole brain in the JS heap just to
    // re-hash it. The cache key is the manifest sha256 and every chunk was
    // sha256 verified before assembly, so size plus key is the receipt.
    const blob = await hit.blob();
    if (blob.size === man.onnx.bytes) return blob;
    await c.delete(hit.url || new URL('zeref-step.onnx?sha256=' + man.onnx.sha256, BASE).href);
  } catch { /* storage unavailable: download instead */ }
  return null;
}

async function storeModel(man, blob) {
  if (!('caches' in self)) return false;
  try {
    const c = await caches.open(CACHE);
    for (const req of await c.keys()) if (!req.url.endsWith(man.onnx.sha256)) await c.delete(req); // older pins
    await c.put(new URL('zeref-step.onnx?sha256=' + man.onnx.sha256, BASE).href,
      new Response(blob, { headers: { 'Content-Type': 'application/octet-stream', 'X-Zeref-Bytes': String(man.onnx.bytes) } }));
    return true;
  } catch { return false; }
}

// Crash fix (2026-12-04): a blob URL for the verified model already sitting in
// Cache Storage. Building the ONNX session from this URL lets ONNX Runtime
// read the bytes straight from the cache instead of from a second 96.7 MB
// copy in the JS heap, so the big buffer can be freed BEFORE the session is
// created. On a phone the old path held the JS copy and the WASM heap copy
// at the same time, on top of the WASM compile spike, and iOS Safari killed
// the tab for it. Returns null when the cache entry is missing.
async function cachedModelUrl(man) {
  if (!('caches' in self)) return null;
  try {
    const c = await caches.open(CACHE);
    const hit = await c.match(new URL('zeref-step.onnx?sha256=' + man.onnx.sha256, BASE).href);
    if (!hit) return null;
    return URL.createObjectURL(await hit.blob());
  } catch { return null; }
}

// The verified ONNX bytes for a manifest (cache first when useCache, else download + sha256 checks).
// Shared by loadBrain and the replay test page (parity.html), which passes useCache:false so a test
// build never replaces the page's cached brain. onProgress({phase, loaded, total})
export async function modelBytes(man, onProgress = () => {}, { useCache = true, signal = null } = {}) {
  if(signal?.aborted)throw Error('Stopped before model download');
  let blob = useCache ? await cachedModel(man) : null, from = 'cache';
  if (blob) onProgress({ phase: 'verified from this device cache', loaded: man.onnx.bytes, total: man.onnx.bytes });
  else {
    from = 'download';
    // Chunked streaming assembly: verify one chunk, keep it as a Blob
    // part, release its JS buffer. Resident JS heap stays near one chunk
    // instead of the whole brain, so iOS does not reclaim the tab.
    const parts = [];
    let off = 0;
    for (const ch of man.onnx.chunks) {
      if(signal?.aborted)throw Error('Stopped before next model chunk');
      const r = await fetch(new URL(ch.file, BASE), { cache: 'no-cache', signal: signal||undefined });
      if (!r.ok) throw new Error(ch.file + ' HTTP ' + r.status);
      // One resident copy per chunk: hash the buffer, then hand that same
      // buffer to the Blob and drop our reference. The old path held the
      // Blob part and its arrayBuffer copy at once, doubling a 47 MB chunk
      // at the peak.
      let buf = new Uint8Array(await r.arrayBuffer());
      if(signal?.aborted)throw Error('Stopped before model verification');
      if (buf.byteLength !== ch.bytes) throw new Error(ch.file + ' size mismatch');
      if ((await sha256Hex(buf)) !== ch.sha256) throw new Error(ch.file + ' failed its sha256 check');
      parts.push(new Blob([buf], { type: 'application/octet-stream' })); off += buf.byteLength;
      buf = null;
      onProgress({ phase: 'downloading', loaded: off, total: man.onnx.bytes });
      await new Promise((resolve) => setTimeout(resolve, 0)); // yield, let GC and paint run
    }
    if (off !== man.onnx.bytes) throw new Error('rebuilt brain size mismatch');
    blob = new Blob(parts, { type: 'application/octet-stream' });
    onProgress({ phase: 'checking sha256', loaded: off, total: man.onnx.bytes });
  }
  return { buf: blob, blob, from };
}

export async function verifiedTokenizer(man) {
  const tr = await fetch(new URL(man.tokenizer.file, BASE), { cache: 'no-cache' });
  if (!tr.ok) throw new Error('tokenizer HTTP ' + tr.status);
  const tbuf = new Uint8Array(await tr.arrayBuffer());
  if ((await sha256Hex(tbuf)) !== man.tokenizer.sha256) throw new Error('tokenizer failed its sha256 check');
  return new ZerefTokenizer(new TextDecoder().decode(tbuf));
}

// onProgress({phase, loaded, total})
export async function loadBrain(man, onProgress = () => {}, opts = {}) {
  const t0 = performance.now();
  let { buf, from } = await modelBytes(man, onProgress,{signal:opts.signal});
  if(opts.signal?.aborted)throw Error('Stopped before tokenizer');
  const tokenizer = await verifiedTokenizer(man);
  // The quantum-record dice (default reply mode). If the record can't be read or verified, the page says so
  // and replies stay greedy; nothing is invented in its place.
  let record = null, recordError = null;
  if (opts.skipDiceTable) {
    // Greedy phone wake: the 1.4 MB dice table and its hash pass stay off
    // the tab beside her brain. Dice can be turned on before a wake.
    recordError = 'dice table not loaded on this device to protect the tab; greedy replies';
  } else {
    try { record = await loadRecord(BASE); } catch (err) { recordError = err && err.message ? err.message : 'quantum record unavailable'; }
  }
  onProgress({ phase: 'starting his brain', loaded: man.onnx.bytes, total: man.onnx.bytes });
  // Crash fix (2026-12-04): the verified bytes are already in Cache Storage
  // (from === 'cache', or just stored above after a download), so build the
  // session from the cache entry and drop the JS copy first. The old path
  // handed the live 96.7 MB buffer to InferenceSession.create, so the JS heap
  // copy, the WASM heap copy, and the WASM compile spike all peaked together
  // and iOS Safari killed the tab. When the cache entry is unavailable for
  // any reason, fall back to creating from the buffer we still hold.
  if(opts.signal?.aborted)throw Error('Stopped before model allocation');
  let sessionUrl = null;
  const stored = from === 'download' ? await storeModel(man, buf) : true;
  sessionUrl = URL.createObjectURL(buf);
  let session;
  // Leanest session build on a phone: WASM only, graph optimizer off,
  // sequential execution, one thread. Same shape the guest worker uses.
  const sessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'disabled', executionMode: 'sequential', intraOpNumThreads: 1, interOpNumThreads: 1, enableCpuMemArena: false, enableMemPattern: false }; // no retained arena growth across turns on a phone
  if (sessionUrl) {
    buf = null; // free the JS copy before the WASM heap copy peaks
    try {
      session = await ort.InferenceSession.create(sessionUrl, sessionOptions);
    } finally {
      URL.revokeObjectURL(sessionUrl);
    }
  } else {
    // Cache entry unavailable: create from the verified buffer we still hold.
    session = await ort.InferenceSession.create(await buf.arrayBuffer(), sessionOptions);
    buf = null;
  }
  if(opts.signal?.aborted){await session.release();throw Error('Stopped and model released')}
  // Conditioning geometry, fail-closed both ways. Old pins declare
  // condition54 / 54 / cond54_direct and must still load (rollback).
  // New pins declare condition62 / 62 / cond62_direct. The graph must
  // carry exactly the declared input: a 62 manifest served into a 54
  // graph, a 54 manifest into a 62 graph, both inputs at once, or an
  // undeclared condition input all refuse before she speaks. That
  // sequencing is why this adapter lands before the first 62 pin
  // export: the page must never refuse a brain it was not ready for,
  // and must never silently feed the wrong width either.
  let conditionSpec = null;
  try {
    conditionSpec = resolveConditioningSpec(man);
  } catch (err) {
    try { session.release(); } catch { /* failed capability check */ }
    throw err;
  }
  const inputNames = Array.isArray(session.inputNames) ? session.inputNames : [];
  const hasCondition54 = inputNames.includes('condition54');
  const hasCondition62 = inputNames.includes('condition62');
  const rawConditioning = man.conditioning || null;
  const conditionWeightGate = !!conditionSpec
    && rawConditioning.weight_gate === 'passed'
    && Number.isInteger(rawConditioning.trained_steps) && rawConditioning.trained_steps > 0
    && Number.isFinite(rawConditioning.direct_weight_l2) && rawConditioning.direct_weight_l2 > 0
    && Number.isFinite(rawConditioning.direct_weight_std) && rawConditioning.direct_weight_std >= 1e-4
    && rawConditioning.direct_weight_std <= 2.0
    && Number.isFinite(rawConditioning.direct_weight_spectral_norm) && rawConditioning.direct_weight_spectral_norm > 0
    && Number.isFinite(rawConditioning.nonzero_input_logit_max_abs_delta) && rawConditioning.nonzero_input_logit_max_abs_delta > 0;
  // Serving geometry: HER54 DERIVED slots 0-17, spark_signal slots
  // 18-53 only from a fresh spark-labelled evaluation, and on a 62
  // pin step_signal slots 54-61 only from an evaluated step block
  // (mask already applied). HER54 hash features 19-53 stay masked out
  // in core.mjs. The vector is frozen for the whole turn, whatever
  // the manifest's per_token_dynamic field says; a true value there
  // is a stale export field, not the served contract. The old
  // per-token dynamic feed was outside training support.
  if (conditionSpec) {
    const graphHasSpec = conditionSpec.dimensions === 62 ? hasCondition62 : hasCondition54;
    const graphHasOther = conditionSpec.dimensions === 62 ? hasCondition54 : hasCondition62;
    if (!graphHasSpec || graphHasOther || !conditionWeightGate) {
      try { session.release(); } catch { /* failed capability check */ }
      throw new Error('manifest requires trained ' + conditionSpec.input
        + ' direct input (' + conditionSpec.dimensions + 'D, ' + conditionSpec.path
        + '), but the verified ONNX session does not provide it');
    }
  }
  if (!conditionSpec && (hasCondition54 || hasCondition62)) {
    try { session.release(); } catch { /* failed capability check */ }
    throw new Error('ONNX session has an undeclared condition input; refusing an ambiguous model contract');
  }
  const cached = stored;
  const sessionKey = 'bb-deada969';
  const restored = await restoreHebbianFastState({
    sessionKey,
    expectedCheckpointPin: man.provenance.training_steps,
  });
  let adaptiveFastState = restored.status === 'OK'
    ? restored.fastState
    : new Float32Array(man.dims.hebbian_dim * man.dims.hebbian_dim);
  let adaptiveStepCount = restored.status === 'OK' ? restored.stepCount : 0;
  return {
    manifest: man, conditioning: conditionSpec, from, cached, seconds: (performance.now() - t0) / 1000,
    sha256: man.onnx.sha256, record, recordError,
    adaptiveState: {
      restored: restored.status === 'OK',
      status: restored.status,
      turn: adaptiveStepCount,
      sha256: restored.status === 'OK' ? restored.sha256 : null,
    },
    decodeTokenIds: (ids) => tokenizer.decode(ids),
    countTokens: (text) => tokenizer.encode(String(text), true).length,
    talk: async (history, text, opts = {}) => {
      const condition = conditionSpec
        ? (opts.condition ?? opts.condition54 ?? null) : null;
      if (conditionSpec && (!Array.isArray(condition)
          || condition.length !== conditionSpec.dimensions))
        throw new Error('HER54 runtime did not provide the ' + conditionSpec.dimensions
          + 'D condition vector required by this brain');
      // No per-token provider is required: core reads the provider
      // once at prefill when one is supplied, masks slots 18-53 to
      // zero unless a fresh spark_signal evaluation was passed with
      // the spark vector already placed there, masks slots 54-61 to
      // zero unless a step_signal evaluation was passed, and freezes
      // the vector for the turn, matching training support.
      const result = await reply(ort, session, man.dims, tokenizer, history, text,
        { ...opts, initialFastState: adaptiveFastState,
          conditioning: conditionSpec,
          initialCondition: condition,
          conditionProvider: conditionSpec
            ? (opts.conditionProvider ?? opts.condition54Provider ?? null) : null,
          conditionSparkSignal: conditionSpec
            ? (opts.conditionSparkSignal ?? opts.condition54SparkSignal ?? null) : null,
          conditionStepSignal: conditionSpec && conditionSpec.dimensions === 62
            ? (opts.conditionStepSignal ?? null) : null,
          conditionDiagnostics: !!conditionSpec
            && (opts.conditionDiagnostics ?? opts.condition54Diagnostics) === true });
      try {
        const nextStepCount = adaptiveStepCount + 1;
        const saved = await saveHebbianFastState({
          sessionKey,
          checkpointPin: man.provenance.training_steps,
          stepCount: nextStepCount,
          fastState: result.fastState,
        });
        adaptiveFastState = Float32Array.from(result.fastState);
        adaptiveStepCount = nextStepCount;
        return { ...result, adaptiveState: { persisted: true, turn: nextStepCount, sha256: saved.sha256 } };
      } catch (err) {
        return { ...result, adaptiveState: { persisted: false,
          error: err && err.message ? err.message : 'adaptive state persistence failed' } };
      }
    },
    // Release the live session so another mouth can start on a freed
    // budget. The fast state is already persisted after every talk turn,
    // so a later load restores it from IndexedDB.
    async release() {
      await session.release();
    },
  };
}
