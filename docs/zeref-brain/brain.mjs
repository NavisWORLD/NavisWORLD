// Loads Zeref's pinned brain into THIS browser and runs it here. No server, no other model.
// Files come only from this site (same origin). Each chunk and the rebuilt ONNX file are checked
// against the sha256 values in manifest.json before use; a mismatch stops everything (no fallback).
// The verified file is kept in Cache Storage, keyed by its sha256, so the next visit skips the download.
import * as ort from './ort/ort.wasm.min.mjs';
import { createIsolatedSession,createIsolatedSplitSession } from './isolated-session.mjs?v=hf-split1';
import {readHFSplitManifest,splitBase,splitWorkerSpec,splitLoopContract} from './hf-split-manifest.mjs?v=2-cachefamily';
import { verifyLoop46 } from './loop46.mjs';
import { validateChunkManifest,readVerifiedModelChunks,dropVerifiedParts } from './verified-model-chunks.mjs?v=parts-only1-pages1-range2-hffamily1';
export { ort };
import { ZerefTokenizer } from './tokenizer.mjs';
import { reply, resolveConditioningSpec } from './core.mjs?v=fold1c-note1-loop46-repair1-senses2-terminal1-fold3-skill2-focus1-sourceage1-vision1-hfsplit1-harness1-dictionary2-peer1-peerfloor1-payloadproof1';
import { loadRecord } from './qrec.mjs';
import { restoreHebbianFastState, saveHebbianFastState, measureFastTurn, saveVerifiedHebbianTurn } from './adaptive-state.mjs?v=heb2-terminal1-pinsha1';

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

// Lean load path (2026-12-26 iPhone crash root fix). The old path held
// three copies of the 96 MiB weights at the session-build moment: the
// Blob parts, the whole-file copy the runtime fetched from the blob
// URL, and the weights inside the runtime. The old comment claimed
// the blob URL avoided the second copy; it did not, the runtime reads
// a URL with fetch plus arrayBuffer, and the Blob stayed alive behind
// the object URL until after the build. Estimated peak was about
// 461 MB against the 450 MB phone budget and Safari killed the tab.
// Now chunks stream into one preallocated buffer, the buffer is
// handed straight to the runtime, and no object URL exists at all.
// Peak holds two copies, about 365 MB by the same estimate.
async function cachedBytes(man, onProgress) {
  if (!('caches' in self)) return null;
  try {
    const c = await caches.open(CACHE);
    const hit = await c.match(new URL('zeref-step.onnx?sha256=' + man.onnx.sha256, BASE).href);
    if (!hit) return null;
    // Never trust a key and size alone. Hash the actual saved bytes.
    const bytes = new Uint8Array(await hit.arrayBuffer());
    if (bytes.byteLength === man.onnx.bytes && await sha256Hex(bytes) === man.onnx.sha256) {
      onProgress({ phase: 'verified from this device cache', loaded: man.onnx.bytes, total: man.onnx.bytes });
      return bytes;
    }
    await c.delete(hit.url || new URL('zeref-step.onnx?sha256=' + man.onnx.sha256, BASE).href);
  } catch { /* storage unavailable: download instead */ }
  return null;
}

// The verified ONNX bytes for a manifest (cache first when useCache,
// else streamed download with per-chunk sha256 checks). One buffer
// total: chunks stream into their slice of it, so resident memory
// during download is the one buffer plus one small network piece.
// Shared by loadBrain and the replay test page (parity.html), which
// passes useCache:false so a test build never replaces the cached
// brain. onProgress({phase, loaded, total}); signal cancels.
export async function modelBytes(man, onProgress = () => {}, { useCache = true, signal = null } = {}) {
  if (signal && signal.aborted) throw new Error('Stopped before model download');
  validateChunkManifest(man);
  if (useCache) {
    const cached = await cachedBytes(man, onProgress);
    if (cached) {
      await dropVerifiedParts(man, BASE);
      return { bytes: cached, buf: cached, blob: null, from: 'cache', resumedChunks: 0, downloadedChunks: 0, cacheComplete: true };
    }
  }
  return readVerifiedModelChunks(man, BASE, onProgress, {useCache,signal});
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
  const custom = opts.adaptiveStore || null;
  if(custom && (typeof custom.restore !== 'function' || typeof custom.save !== 'function' || typeof opts.sessionKey !== 'string' || !opts.sessionKey.startsWith('beast-local-'))) throw new Error('Local beast requires explicit isolated adaptive storage');
  const restoreState=custom?custom.restore:restoreHebbianFastState,saveState=custom?custom.save:saveHebbianFastState;
  // Explicit alternate route only. Re-read its proof at the current pin;
  // normal Wake never loads or downloads any alternate graph.
  let split=null;
  if(opts.hfSplit){
    split=await readHFSplitManifest(man,{signal:opts.signal||null});
    if(!split||split.aggregate.sha256!==opts.hfSplit.aggregate?.sha256)throw Error('HF split release changed or unavailable');
    if(opts.isolatedWorker===false)throw Error('HF split needs the dedicated native worker');
  }
  let bytes=null,from='cache',resumedChunks=0,downloadedChunks=0,cacheComplete=true,cacheStats=null;
  if(!split)({bytes,from,resumedChunks,downloadedChunks,cacheComplete,cacheStats}=await modelBytes(man, onProgress, { signal: opts.signal || null }));
  if (opts.signal && opts.signal.aborted) { bytes = null; throw new Error('Stopped before tokenizer'); }
  let tokenizer = await verifiedTokenizer(man);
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
  onProgress({ phase: 'starting his brain', loaded: split?0:man.onnx.bytes, total: split?split.aggregate.bytes:man.onnx.bytes });
  if (opts.signal && opts.signal.aborted) { bytes = null; throw new Error('Stopped before model allocation'); }
  // The ordered, digest-addressed verified parts are the saved model.
  // Do not build another 206 MB Response before the isolated WASM session.
  // The previous full-file cache remains readable for existing saved pins.
  await new Promise(resolve => setTimeout(resolve, 0));
  if (opts.signal?.aborted) { bytes = null; throw new Error('Stopped before session build'); }
  // Leanest session build on a phone: WASM only, graph optimizer off,
  // sequential execution, one thread. The buffer goes straight to the
  // runtime: no blob, no object URL, no fetched third copy.
  const sessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'disabled', executionMode: 'sequential', intraOpNumThreads: 1, interOpNumThreads: 1, enableCpuMemArena: false, enableMemPattern: false }; // no retained arena growth across turns on a phone
  let session;
  try {
    if(split){
      let done=0;
      const keepModels=Object.values(split.graphs).map(g=>g.sha256);
      cacheStats={savedBytes:0,savedPages:0,failedPages:0,networkBytes:0,reusedBytes:0,rangeRequests:0,rangeAttempts:0,rangeFallbacks:0,opened:true,failures:{},rangeFaults:{}};
      session=await createIsolatedSplitSession(splitWorkerSpec(split),async(name,signal)=>{
        const graph=split.graphs[name];
        const r=await readVerifiedModelChunks({onnx:graph},splitBase(),p=>onProgress({...p,loaded:done+p.loaded,total:split.aggregate.bytes}),{signal,keepModels});
        done+=graph.bytes;resumedChunks+=r.resumedChunks||0;downloadedChunks+=r.downloadedChunks||0;
        if(r.from!=='cache')from='download';
        cacheComplete=cacheComplete&&r.cacheComplete===true;
        const c=r.cacheStats||{};
        for(const k of ['savedBytes','savedPages','failedPages','networkBytes','reusedBytes','rangeRequests','rangeAttempts','rangeFallbacks'])cacheStats[k]+=c[k]||0;
        cacheStats.opened=cacheStats.opened&&c.opened===true;
        cacheStats.readbackTimedOut=cacheStats.readbackTimedOut||c.readbackTimedOut===true;
        for(const key of ['failures','rangeFaults'])for(const [k,v] of Object.entries(c[key]||{}))cacheStats[key][k]=(cacheStats[key][k]||0)+v;
        onProgress({phase:'initializing verified HF '+name+' graph in worker',loaded:done,total:split.aggregate.bytes});
        return r.bytes;
      },sessionOptions,{signal:opts.signal});
    }else{
      session = (opts.isolatedWorker ?? (typeof window !== "undefined" && typeof Worker === "function"))
        ? await createIsolatedSession(bytes,sessionOptions,{signal:opts.signal})
        : await ort.InferenceSession.create(bytes, sessionOptions);
    }
  } finally {
    bytes = null; // the runtime holds its own weights now; drop ours
  }
  if (opts.signal && opts.signal.aborted) { try { await session.release(); } catch { /* already released */ } throw new Error('Stopped and model released'); }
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
    try { await session.release(); } catch { /* failed capability check */ }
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
      try { await session.release(); } catch { /* failed capability check */ }
      throw new Error('manifest requires trained ' + conditionSpec.input
        + ' direct input (' + conditionSpec.dimensions + 'D, ' + conditionSpec.path
        + '), but the verified ONNX session does not provide it');
    }
  }
  if (!conditionSpec && (hasCondition54 || hasCondition62)) {
    try { await session.release(); } catch { /* failed capability check */ }
    throw new Error('ONNX session has an undeclared condition input; refusing an ambiguous model contract');
  }
  let loopContract=null;
  try {
    if(split){
      if(!session.outputNames?.includes('loop46_depth')||!session.outputNames?.includes('loop46_executed'))throw Error('HF split worker missing actual pass receipts');
      loopContract=splitLoopContract(split);
    }else loopContract=verifyLoop46(man,session.outputNames);
  } catch (error) {
    try { await session.release(); } catch { /* no use after rejection */ }
    throw error;
  }
  const cached = cacheComplete === true;
  const sessionKey = custom?opts.sessionKey:'bb-deada969';
  const checkpointSha256=man.provenance.checkpoint_sha256;
  if(!custom && (typeof checkpointSha256!=='string'||!/^[a-f0-9]{64}$/.test(checkpointSha256))){
    try{await session.release();}catch{/* refuse an unbound native mouth */}
    throw new Error('Native fast state requires the exact manifest checkpoint SHA');
  }
  let restored;
  try {
    restored = await restoreState({
      sessionKey,
      expectedCheckpointPin: man.provenance.training_steps,
      ...(!custom ? {expectedCheckpointSha256:checkpointSha256} : {}),
      expectedLength: man.dims.hebbian_dim * man.dims.hebbian_dim,
    });
  } catch(error){try{await session.release();}catch{/* failed durable restoration */}throw error;}
  const restoredUsable = (restored.status === 'OK' || restored.status === 'MIGRATED')
    && restored.fastState && restored.fastState.length === man.dims.hebbian_dim * man.dims.hebbian_dim;
  let adaptiveFastState = restoredUsable
    ? restored.fastState
    : new Float32Array(man.dims.hebbian_dim * man.dims.hebbian_dim);
  let adaptiveStepCount = Number.isSafeInteger(restored.stepCount) ? restored.stepCount : 0;
  let adaptiveParentSha256 = restored.sha256 ?? null;
  // Preserve the archive/migration/refusal receipt through the first
  // successful native turn, not just while the loading status is visible.
  const migrationReceipt = state => state.migration??(state.archiveKey?{
    status:state.status,archiveKey:state.archiveKey,previousPin:state.previousPin??null,
    previousCheckpointSha256:state.previousCheckpointSha256??null,
    checkpointSha256,matrixPreserved:false,learnedTurn:false}:null);
  let pendingMigration=migrationReceipt(restored);
  if (!custom && restored.status === 'TAMPER_DETECTED') {
    try { await session.release(); } catch { /* malformed storage, no turn served */ }
    throw new Error('Hebbian stored matrix integrity failed; refusing a silent reset');
  }
  // A resident mouth can be open in multiple tabs. Re-read the latest
  // local matrix under a document-spanning lock when available, and
  // still require predecessor compare-and-swap at the durable write.
  let turnTail = Promise.resolve();
  async function refreshAdaptiveState() {
    if (custom) return;
    const latest = await restoreState({
      sessionKey, expectedCheckpointPin: man.provenance.training_steps,
      expectedCheckpointSha256:checkpointSha256,
      expectedLength: man.dims.hebbian_dim * man.dims.hebbian_dim,
    });
    if (latest.status === 'TAMPER_DETECTED')
      throw new Error('Hebbian stored matrix integrity failed; refusing a silent reset');
    const usable = (latest.status === 'OK' || latest.status === 'MIGRATED')
      && latest.fastState?.length === man.dims.hebbian_dim * man.dims.hebbian_dim;
    adaptiveFastState = usable ? latest.fastState
      : new Float32Array(man.dims.hebbian_dim * man.dims.hebbian_dim);
    adaptiveStepCount = Number.isSafeInteger(latest.stepCount) ? latest.stepCount : 0;
    adaptiveParentSha256 = latest.sha256 ?? null;
    pendingMigration=migrationReceipt(latest)??pendingMigration;
  }
  return {
    manifest: man, conditioning: conditionSpec, from, cached, resumedChunks, downloadedChunks, cacheStats:cacheStats||null, seconds: (performance.now() - t0) / 1000,
    sha256: split?split.aggregate.sha256:man.onnx.sha256, route:split?'hf-split':'native', modelBytes:split?split.aggregate.bytes:man.onnx.bytes, record, recordError,
    adaptiveState: {
      restored: restoredUsable,
      status: restored.status,
      previousPin: restored.previousPin || null,
      archiveKey: restored.archiveKey || null,
      turn: adaptiveStepCount,
      sha256: restoredUsable ? restored.sha256 : null,
      checkpointSha256: restored.checkpointSha256??null,
      previousCheckpointSha256:restored.previousCheckpointSha256??null,
      migration:pendingMigration,
    },
    decodeTokenIds: (ids) => tokenizer.decode(ids),
    countTokens: (text) => tokenizer.encode(String(text), true).length,
    talk: (history, text, opts = {}) => {
      const run = async () => {
      await refreshAdaptiveState();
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
      const initialFastSha256 = await sha256Hex(adaptiveFastState);
      const result = await reply(ort, session, man.dims, tokenizer, history, text,
        { ...opts, initialFastState: adaptiveFastState,
          // The selected terminal token has not yet traversed the graph
          // in ordinary decoding. Flush it before persisting this turn.
          commitFinalToken: opts.adaptiveCommit !== false,
          conditioning: conditionSpec, loop46: loopContract,
          initialCondition: condition,
          conditionProvider: conditionSpec
            ? (opts.conditionProvider ?? opts.condition54Provider ?? null) : null,
          conditionSparkSignal: conditionSpec
            ? (opts.conditionSparkSignal ?? opts.condition54SparkSignal ?? null) : null,
          conditionStepSignal: conditionSpec && conditionSpec.dimensions === 62
            ? (opts.conditionStepSignal ?? null) : null,
          conditionDiagnostics: !!conditionSpec
            && (opts.conditionDiagnostics ?? opts.condition54Diagnostics) === true });
      if(split)result.servingReceipt.hfSplit={schema:'zeref-hf-split-serving/v1',label:'DERIVED',mode:split.mode,releaseTag:split.release_tag,checkpointSha256,sourceRevision:split.hf_source_revision,sourceSha256:split.hf_source_sha256,graphAggregateSha256:split.aggregate.sha256,workerProofSha256:split.proof.worker_sha256,physicalIPhoneVerified:false};
      const finalFastSha256 = await sha256Hex(result.fastState);
      const accounting = { ...result.hebbianAccounting, nativeRoute:split?'hf-split':'native', hfGraphAggregateSha256:split?split.aggregate.sha256:null,
        checkpointSha256,
        predecessorStateSha256: adaptiveParentSha256,
        migration:pendingMigration,
        initialFastSha256, finalFastSha256,
        counterfactualDurableWrites: 0 };
      // Candidate study is read-only until a verified lesson is admitted.
      if (opts.adaptiveCommit === false) return {...result, adaptiveState:{
        persisted:false, readback_verified:false, scratch:true, committed:false,
        turn:adaptiveStepCount, growth:measureFastTurn(adaptiveFastState,result.fastState),
        tokenAccounting:{...accounting, confirmedGraphUpdates:0, durableMatrixWrites:0, persistenceStatus:'scratch_only'}}};
      try {
        if (!Number.isSafeInteger(accounting.evaluatedPositions)
            || accounting.evaluatedPositions < 1
            || accounting.evaluatedSelectedTokens !== accounting.selectedTokens)
          throw new Error('Native terminal token was not evaluated exactly once');
        const nextStepCount = adaptiveStepCount + 1;
        const growth = measureFastTurn(adaptiveFastState, result.fastState);
        const saved = custom
          ? await saveState({sessionKey, checkpointPin: man.provenance.training_steps,
              stepCount: nextStepCount, fastState: result.fastState})
          : await saveVerifiedHebbianTurn({sessionKey, checkpointPin: man.provenance.training_steps,
              checkpointSha256, stepCount: nextStepCount, before: adaptiveFastState, after: result.fastState,
              expectedPreviousSha256: adaptiveParentSha256});
        adaptiveFastState = Float32Array.from(result.fastState);
        adaptiveStepCount = nextStepCount;
        adaptiveParentSha256 = saved.sha256 ?? null;
        const verified = !custom && saved.readback_verified === true;
        if(verified)pendingMigration=null;
        return { ...result, adaptiveState: { persisted: !custom && saved.readback_verified === true,
          staged: !!custom, turn: nextStepCount, sha256: saved.sha256, growth,
          readback_verified: verified,
          tokenAccounting:{...accounting, confirmedGraphUpdates:verified?accounting.evaluatedPositions:0,
            durableMatrixWrites:verified?1:null, persistenceStatus:verified?'readback_verified':'local_beast_staged'} } };
      } catch (err) {
        return { ...result, adaptiveState: { persisted: false, readback_verified:false,
          tokenAccounting:{...accounting, confirmedGraphUpdates:0, durableMatrixWrites:null, persistenceStatus:'not_confirmed'},
          error: err && err.message ? err.message : 'adaptive state persistence failed' } };
      }
      };
      const serialized = () => {
        const locks = !custom && globalThis.navigator?.locks;
        return locks && typeof locks.request === 'function'
          ? locks.request('zeref-native-hebbian:'+sessionKey, {mode:'exclusive'}, run) : run();
      };
      const next = turnTail.then(serialized);
      turnTail = next.catch(() => {});
      return next;
    },
    // Release the live session so another mouth can start on a freed
    // budget. The fast state is already persisted after every talk turn,
    // so a later load restores it from IndexedDB.
    runtimeIsolation: session.isolatedWorker === true ? "dedicated-worker" : "page-runtime",
    async release() {
      await turnTail;
      if (!session) return;
      await session.release();
      session = null;
      tokenizer = null;
      record = null;
      this.record = null;
    },
  };
}
