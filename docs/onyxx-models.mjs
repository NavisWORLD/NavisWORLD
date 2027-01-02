// Onyxx guest voices: a curated Hugging Face shelf of browser-loadable ONNX
// repositories. Entries are checked for task, Transformers.js support, and
// model-card provenance. A repository existing does not prove it will fit
// this device or expose a chat template, so both are handled at load time.
// The small SmolLM2 instruct model is the first mobile smoke-test target.
//
// A teacher/guest model runs on this device, in a worker, from weights
// downloaded once from the Hugging Face hub and saved in this browser. It
// assists behind glass only, labelled TEACHER_NOT_BEAST_VOICE: it is never
// a visible speaker and never speaks as Zeref. Zeref is always the model
// speaking shown to the user; her pinned brain writes every visible reply
// verbatim, learning from and deciphering the teacher candidate. Measured device preflight
// now refuses unsafe variants; resident, streaming, and slow modes pick
// the smallest published quantization, download in chunks with progress
// and cancel, keep one model resident at a time, fold context, serialize
// generation, and checkpoint before heavy work so an interrupted load can
// resume from saved pieces. Loading and talking happen in a worker off
// the page thread, so the page stays responsive and never refreshes.
//
// Plugged into her: the chosen voice also gets her live quantum record,
// math, and signals in its prompt, the same way the Live Math space
// plugs a model into her. The quantum record loads through the page's
// own verified loader (zeref-brain/qrec.mjs), the dice draw, gain, rho,
// and condition54 come from the public ledger the page already polls,
// the receipt math comes from the HER54 receipt it already polls, the
// diary tick and mood come from the live card it already polls, and the
// senses come from the same opted-in summary her own replies read. A
// feed that is off sends nothing about signals, never a 0 placeholder.
// Each message is hashed to one bias number, bounded -1 to 1, the way
// the Live Math space hashes words into her Spark as bias. Nothing here
// is invented: a value the page does not have stays unavailable.
//
// Two shelf ids differ from the first draft of the list, because the
// first ids did not check out against the hub: Qwen3 0.6B loads from
// onnx-community/Qwen3-0.6B-ONNX, the verified Transformers.js repo, and
// the coder voice loads from onnx-community/Qwen2.5-Coder-1.5B-Instruct,
// the verified Transformers.js repo, in its instruct form, which is the
// one meant for conversation. The worker reports a failed load plainly,
// so a wrong id can never pretend to work.
import { deleteHelperModelCache } from './onyxx-model-cache.mjs?v=1';
import {collectDeviceInputs,planModelPreflight,preflightText,deviceHostConsent,cachedHelperBytes,evictStaleModelCaches,evictReceiptText} from './model-preflight.mjs?v=profile2-chunks1';
import { loadRecord, turnSeed } from './zeref-brain/qrec.mjs';
import { physicsRuntime, prepareRuntimeTurn, hashBias, liveLedger, liveReceipt, liveCard, liveStep, liveRho } from './her54-runtime-host.mjs?v=units3-micro1-bio1-body1-sense1-private1-sourceage1-sensorcloud1-bodybio1';
import { createDeviceModelProfile, estimateModelMB, estimatePeakMB, modelMode, modelModeLabel, modelLoadWarning, modelLoadAttempts, measuredVariantCandidates, modelShelfOrder, foldContextLines, memoryGovernorPlan, needsPeakWarning, peakBudgetMB, defaultResidentModel, teacherGenerationPlan, fitLabel } from './onyxx-model-policy.mjs?v=profile2';
import { resolveModelCodec, encodeModelInput, decodeModelOutput, translateTeacherForGuest } from './zeref-brain/model-translator.mjs?v=talkfix1';

'use strict';

// params is the parameter count; sizeMB is an override where the shipped
// file is bigger than the 4-bit estimate (a quantized-only file, or a
// 4-bit-plus-16-bit file). The estimate is labeled "about" on the card.
const SHELF = [
  { id: 'HuggingFaceTB/SmolLM2-360M-Instruct', name: 'SmolLM2 360M Instruct', params: 360e6, paramsLabel: '360M', kind: 'chat', sizeMB: 263, license: 'Apache-2.0', verifiedOpen: true },
  { id: 'onnx-community/SmolLM2-135M-Instruct-ONNX-MHA', name: 'SmolLM2 135M Instruct', params: 135e6, paramsLabel: '135M', kind: 'chat', sizeMB: 115, license: 'Apache-2.0', verifiedOpen: true },
  { id: 'Xenova/distilgpt2', name: 'DistilGPT-2', params: 82e6, paramsLabel: '82M', kind: 'base' },
  { id: 'Xenova/gpt2', name: 'GPT-2', params: 124e6, paramsLabel: '124M', kind: 'base' },
  { id: 'Xenova/gpt-neo-125M', name: 'GPT-Neo 125M', params: 125e6, paramsLabel: '125M', kind: 'base' },
  { id: 'Xenova/opt-125m', name: 'OPT 125M', params: 125e6, paramsLabel: '125M', kind: 'base' },
  { id: 'Xenova/opt-350m', name: 'OPT 350M', params: 350e6, paramsLabel: '350M', kind: 'base' },
  { id: 'Xenova/LaMini-GPT-124M', name: 'LaMini-GPT 124M', params: 124e6, paramsLabel: '124M', kind: 'base' },
  { id: 'Xenova/pythia-160m', name: 'Pythia 160M', params: 160e6, paramsLabel: '160M', kind: 'base' },
  { id: 'Xenova/pythia-410m', name: 'Pythia 410M', params: 410e6, paramsLabel: '410M', kind: 'base' },
  { id: 'onnx-community/SmolLM2-135M-ONNX', name: 'SmolLM2 135M', params: 135e6, paramsLabel: '135M', kind: 'base' },
  { id: 'onnx-community/SmolLM2-360M-ONNX', name: 'SmolLM2 360M', params: 360e6, paramsLabel: '360M', kind: 'base', sizeMB: 369, license: 'Apache-2.0', verifiedOpen: true },
  { id: 'onnx-community/Qwen2.5-0.5B', name: 'Qwen2.5 0.5B', params: 500e6, paramsLabel: '0.5B', kind: 'base', sizeMB: 786, license: 'Apache-2.0', verifiedOpen: true },
  { id: 'onnx-community/Qwen2.5-1.5B-Instruct', name: 'Qwen2.5 1.5B Instruct', params: 1.5e9, paramsLabel: '1.5B', kind: 'chat', license: 'Apache-2.0', verifiedOpen: true },
  { id: 'onnx-community/Qwen3-0.6B-Instruct-ONNX', name: 'Qwen3 0.6B Instruct', params: 600e6, paramsLabel: '0.6B', kind: 'chat', sizeMB: 997, license: 'Apache-2.0', verifiedOpen: true }, 
  { id: 'Xenova/Qwen1.5-1.8B-Chat', name: 'Qwen1.5 1.8B Chat', params: 1.8e9, paramsLabel: '1.8B', kind: 'chat', sizeMB: 1800 },
  { id: 'onnx-community/Qwen2.5-Coder-1.5B-Instruct', name: 'Qwen2.5 Coder 1.5B', params: 1.5e9, paramsLabel: '1.5B', kind: 'chat', license: 'Apache-2.0', verifiedOpen: true }, 
  { id: 'onnx-community/Qwen3-1.7B-ONNX', name: 'Qwen3 1.7B', params: 1.7e9, paramsLabel: '1.7B', kind: 'chat', license: 'Apache-2.0', verifiedOpen: true }, 
  { id: 'Xenova/TinyLlama-1.1B-Chat-v1.0', name: 'TinyLlama 1.1B Chat', params: 1.1e9, paramsLabel: '1.1B', kind: 'chat' },
  { id: 'Xenova/codegen-350M-mono', name: 'CodeGen 350M', params: 350e6, paramsLabel: '350M', kind: 'base' },
  { id: 'Xenova/bloom-560m', name: 'BLOOM 560M', params: 560e6, paramsLabel: '560M', kind: 'base' },
  { id: 'Xenova/LaMini-GPT-774M', name: 'LaMini-GPT 774M', params: 774e6, paramsLabel: '774M', kind: 'base' },
  { id: 'onnx-community/Phi-3.5-mini-instruct-onnx-web', name: 'Phi-3.5 Mini 3.8B', params: 3.8e9, paramsLabel: '3.8B', kind: 'chat', sizeMB: 2200, webgpuOnly: true, license: 'MIT', verifiedOpen: true }, 
  // Added 2026-12-04: more open voices, all verified live against the hub.
  // Chat voices first, then base voices. Sizes are the measured 4-bit files.
  { id: 'onnx-community/Qwen2.5-0.5B-Instruct', name: 'Qwen2.5 0.5B Instruct', params: 500e6, paramsLabel: '0.5B', kind: 'chat', sizeMB: 786, license: 'Apache-2.0', verifiedOpen: true }, 
  { id: 'onnx-community/Qwen2.5-Coder-0.5B-Instruct', name: 'Qwen2.5 Coder 0.5B', params: 500e6, paramsLabel: '0.5B', kind: 'chat', sizeMB: 822, license: 'Apache-2.0', verifiedOpen: true }, 
  { id: 'onnx-community/Qwen2.5-Math-1.5B-Instruct', name: 'Qwen2.5 Math 1.5B', params: 1.5e9, paramsLabel: '1.5B', kind: 'chat', sizeMB: 1677 },
  { id: 'onnx-community/Qwen2.5-Coder-3B-Instruct', name: 'Qwen2.5 Coder 3B', params: 3e9, paramsLabel: '3B', kind: 'chat', sizeMB: 3043 },
    { id: 'onnx-community/DeepSeek-R1-Distill-Qwen-1.5B-ONNX', name: 'DeepSeek R1 Distill Qwen 1.5B', params: 1.5e9, paramsLabel: '1.5B', kind: 'chat', sizeMB: 1875 },
  { id: 'HuggingFaceTB/SmolLM3-3B-ONNX', name: 'SmolLM3 3B', params: 3e9, paramsLabel: '3B', kind: 'chat', sizeMB: 2843, license: 'Apache-2.0', verifiedOpen: true }, 
  { id: 'onnx-community/Qwen2.5-1.5B', name: 'Qwen2.5 1.5B', params: 1.5e9, paramsLabel: '1.5B', kind: 'base', sizeMB: 1705 },
  { id: 'onnx-community/SmolLM-360M-ONNX', name: 'SmolLM 360M', params: 360e6, paramsLabel: '360M', kind: 'base', sizeMB: 369 },
  { id: 'Xenova/pythia-14m', name: 'Pythia 14M', params: 14e6, paramsLabel: '14M', kind: 'base', sizeMB: 29 },
  { id: 'Xenova/pythia-31m', name: 'Pythia 31M', params: 31e6, paramsLabel: '31M', kind: 'base', sizeMB: 60 },
  { id: 'Xenova/pythia-70m', name: 'Pythia 70M', params: 70e6, paramsLabel: '70M', kind: 'base', sizeMB: 125 },
  { id: 'Xenova/LaMini-Neo-125M', name: 'LaMini Neo 125M', params: 125e6, paramsLabel: '125M', kind: 'base', sizeMB: 213 },
  { id: 'Xenova/LaMini-Cerebras-590M', name: 'LaMini Cerebras 590M', params: 590e6, paramsLabel: '590M', kind: 'base', sizeMB: 612 },
];

const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent || '') ||
  (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
const LOW_MEMORY = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory < 4;
const SMALL_SCREEN = (window.innerWidth || 1024) < 768;
const HAS_WEBGPU = typeof navigator !== 'undefined' && !!navigator.gpu;
// Whole-device help consent lives in Settings (device compute toggle).
// It is read fresh at render and load time, never duplicated here: with
// consent the budget is larger and WebGPU is tried first on iPhone;
// without it the protective default budget applies. Settings stay in
// Settings; this shelf only reads the switch.
function hostConsentOn(){return deviceHostConsent();}
function deviceProfile() {
  return createDeviceModelProfile({
    isIOS: IS_IOS,
    lowMemory: LOW_MEMORY,
    smallScreen: SMALL_SCREEN,
    hasWebGPU: HAS_WEBGPU,
    hostConsent: hostConsentOn(),
    deviceMemory: typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : null,
  });
}
const DEVICE_PROFILE = deviceProfile();
const LIGHT = IS_IOS || window.__zerefSafeMode === true;
const TEARDOWN_MS = LIGHT ? 2500 : 700;
const setPeak = (on) => { try { window.__zerefSetPeakBusy && window.__zerefSetPeakBusy(on); } catch {} };
// Teacher generation wall clock comes from teacherGenerationPlan in the
// policy module: 30 seconds on a light device, 60 on desktop. The old
// fixed 180 second timeout let optional help behind glass hold a phone
// hello hostage for three minutes before Zeref could answer.
const LOAD_TIMEOUT_MS = 10 * 60 * 1000;

let worker = null;
let loaded = null;
let mouth = 'zeref';
let loading = null;
let nextId = 1;
let lastTransfer = null;
let armedWarningId = null; // warning gate: slow loads need a second tap
let generationQueue = Promise.resolve(); // serialized generation
let activeGenerationFinish = null;
let helperIdleTimer=null;
function armHelperIdle(){clearTimeout(helperIdleTimer);helperIdleTimer=setTimeout(()=>{if(!loading&&!activeGenerationFinish&&loaded)unloadModel(false)},45000)} // settles the in-flight generation if its worker is unloaded
const CHECKPOINT_KEY = 'onyxx-model-load-checkpoint-v1';
function saveCheckpoint(entry, mode) {
  try {
    localStorage.setItem(CHECKPOINT_KEY, JSON.stringify({
      modelId: entry.id, name: entry.name, mode, at: new Date().toISOString(),
    }));
  } catch { /* checkpoint is best effort; the load still proceeds */ }
}
function readCheckpoint() {
  try { return JSON.parse(localStorage.getItem(CHECKPOINT_KEY) || 'null'); } catch { return null; }
}
function clearCheckpoint() {
  try { localStorage.removeItem(CHECKPOINT_KEY); } catch { /* nothing to clear */ }
}

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function setText(id, text) { const n = $(id); if (n) n.textContent = text; }
function setStatus(text) { setText('models-status', text); }
function estMB(m) { return estimateModelMB(m); }

// Measured candidate size first; allocation is gated below.
function attemptsFor(m, availableDtypes, profile) {
  return measuredVariantCandidates(profile||deviceProfile(),m.variantDetails||{});
}

function probeModel(entry, reuseWorker) {
  return new Promise((resolve) => {
    let w;
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (w) {
        w.removeEventListener('message', onProbeMsg);
        w.removeEventListener('error', onProbeError);
      }
      if (w && !reuseWorker) w.terminate();
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, message: 'model capability probe timed out' }), 45000);
    try { w = reuseWorker || spawnWorker(); }
    catch (err) { finish({ ok: false, message: err && err.message ? err.message : 'could not start probe worker' }); return; }
    const onProbeMsg = (event) => {
      const data = event && event.data;
      if (!data || data.modelId !== entry.id) return;
      if (data.type === 'probe-result') finish({ ok: true, dtypes: data.dtypes || [], variants: data.variants || {},architecture:data.architecture||null });
      else if (data.type === 'probe-error') finish({ ok: false, message: data.message || 'model capability probe failed' });
    };
    const onProbeError = (event) => finish({ ok: false, message: event && event.message ? event.message : 'probe worker failed' });
    w.addEventListener('message', onProbeMsg);
    w.addEventListener('error', onProbeError);
    w.postMessage({ type: 'probe', modelId: entry.id });
  });
}

function spawnWorker() {
  return new Worker('onyxx-model-worker.js?v=galaxy4-tokenbudget-empty1', { type: 'module' });
}
function killWorker() {
  if (!worker) { window.__zerefClearModelPeak?.('guest'); return; }
  try { worker.terminate(); } catch { /* already gone */ }
  worker = null;
  window.__zerefLastModelRelease={owner:'guest',method:'worker terminated',at:Date.now()};
  window.__zerefClearModelPeak?.('guest');
  // Terminating a worker mid-generation sends no message back, so the
  // generation promise would never settle: peak stayed raised, pollers
  // stayed paused, and the serialized queue blocked every later turn.
  if (activeGenerationFinish) {
    const finish = activeGenerationFinish;
    activeGenerationFinish = null;
    const err = new Error('teacher worker was unloaded before it answered; no teacher words were used this turn');
    err.code = 'teacher_unloaded';
    finish(err);
  }
}

function showProgress(on) {
  const p = $('models-progress');
  if (p) p.hidden = !on;
  if (on) {
    const bar = $('models-bar');
    if (bar) bar.value = 0;
  }
}
function cancelLoad() {
  if (!loading) return;
  const entry = loading.entry;
  loading.cancelled = true;
  if (typeof loading.cancel === 'function') loading.cancel();
  killWorker();
  loading = null; setPeak(false);
  showProgress(false);
  setStatus('Cancelled loading ' + entry.name + '. The page did not refresh. Pieces already saved on this device stay saved; tap Resume load on its card to continue from them.');
  document.body.classList.remove('model-loading');
  renderShelf();
}
function updateProgress(d) {
  const bar = $('models-bar');
  let frac = null;
  if (typeof d.progress === 'number' && isFinite(d.progress)) frac = d.progress;
  else if (typeof d.loaded === 'number' && typeof d.total === 'number' && d.total > 0) frac = d.loaded / d.total;
  if (bar && frac !== null) bar.value = Math.max(0, Math.min(1, frac));
  const pct = frac !== null ? ' ' + Math.round(frac * 100) + ' percent' : '';
  const file = d.file ? String(d.file).split('/').pop() : 'model pieces';
  setText('models-progress-text', 'Downloading in chunks: ' + file + pct + '. The page stays usable. Cancel stops this load.');
}

function tryLoad(entry, attempt, n, total) {
  return new Promise((resolve) => {
    const w = worker;
    let done = false, lastStage='preflight';
    const finish = (ok, message, chatTemplate, dtype, stage=lastStage) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      w.removeEventListener('message', onMsg);
      w.removeEventListener('error', onWorkerError);
      w.removeEventListener('messageerror', onMessageError);
      resolve({ ok, message: message || '', chatTemplate: chatTemplate !== false, dtype: dtype || '',stage });
    };
    const timer = setTimeout(() => finish(false, 'timed out after 10 minutes'), LOAD_TIMEOUT_MS);
    if (loading) loading.cancel = () => finish(false, 'cancelled by you');
    const onMsg = (e) => {
      const d = e && e.data;
      if (!d) return;
      if (d.type === 'progress') {lastStage=d.stage||lastStage;updateProgress(d);}
      else if (d.type === 'loaded') finish(true, '', d.chatTemplate, d.dtype,d.stage);
      else if (d.type === 'error') finish(false, (d.errorName ? d.errorName + ': ' : '') + (d.message || 'load failed') + (d.dtype ? ' [' + d.dtype + ', ' + (d.device || 'unknown device') + ']' : ''),null,null,d.stage||lastStage);
    };
    const onWorkerError = (e) => finish(false, e && e.message ? 'worker failed: ' + e.message : 'worker failed while loading model');
    const onMessageError = () => finish(false, 'worker returned an unreadable model-loader message');
    w.addEventListener('message', onMsg);
    w.addEventListener('error', onWorkerError);
    w.addEventListener('messageerror', onMessageError);
    setStatus('Preflight: '+preflightText(attempt.preflight)+' Loading '+entry.name+' ('+attempt.dtype+' on '+attempt.device+'). Cancel works any time.');
    w.postMessage({
      type: 'load',
      modelId: entry.id,
      dtype: attempt.dtype,
      device: attempt.device,
      isChat: entry.kind === 'chat',
      mode: modelMode(entry, DEVICE_PROFILE),
      preflight: attempt.preflight,
    });
  });
}

const pendingOutcomes = [];
let outcomeTimer = null;
function flushOutcomes() {
  if (window.__zerefPeakBusy || !pendingOutcomes.length) {
    if (pendingOutcomes.length) outcomeTimer = setTimeout(flushOutcomes, 5000);
    return;
  }
  const next = pendingOutcomes.shift();
  recordGuestLoadOutcomeNow(next.entry, next.attempt, next.success, next.message)
    .finally(() => { if (pendingOutcomes.length) outcomeTimer = setTimeout(flushOutcomes, 1000); });
}
async function recordGuestLoadOutcome(entry, attempt, success, message) {
  // Light devices: ledger writing waits until after the peak. Physics
  // feedback is cheap and immediate; the append-only record is queued.
  if (LIGHT) {
    try { physicsRuntime.feedback('guest-model-load:' + entry.id + ':' + (attempt.dtype || 'unknown')); } catch {}
    pendingOutcomes.push({ entry, attempt, success, message });
    if (!outcomeTimer) outcomeTimer = setTimeout(flushOutcomes, 5000);
    return null;
  }
  return recordGuestLoadOutcomeNow(entry, attempt, success, message);
}
async function recordGuestLoadOutcomeNow(entry, attempt, success, message) {
  const outcome = success ? 'loaded' : 'failed';
  const detail = 'guest-model-load:' + entry.id + ':' + (attempt.dtype || 'unknown') + ':' + (attempt.device || 'unknown') + ':' + outcome + ':' + String(message || '').slice(0, 300);
  physicsRuntime.feedback(detail);
  const snapshot = physicsRuntime.snapshot();
  try {
    const memory = await import('./zeref-brain/git-memory.mjs');
    await memory.appendMemoryEvent({
      type: 'guest_model_load',
      content: {
        modelId: entry.id,
        modelName: entry.name,
        dtype: attempt.dtype || 'unknown',
        device: attempt.device || 'unknown',
        outcome,
        detail: String(message || '').slice(0, 1000),
        physicsRuntime: snapshot,
      },
      metadata: {
        source: 'onyxx_guest_loader',
        modelId: entry.id,
        dtype: attempt.dtype || 'unknown',
        device: attempt.device || 'unknown',
        outcome,
      },
      sessionKey: 'bb-deada969',
    });
  } catch { /* load feedback still advances HER54 when durable storage is unavailable */ }
  return snapshot;
}

async function loadModel(entry) {
  if(window.__zerefPrivateDeletionActive)return;
  if (loading) return;
  if (document.hidden) return;
  if (window.__zerefPeakBusy) { setStatus('Another model is loading or answering right now. One model at a time on this device; try again when it finishes.'); return; }
  if (loaded && loaded.id === entry.id) { setMouth('guest'); return; }
  const profile = deviceProfile();
  const mode = modelMode(entry, profile);
  if (window.__zerefSafeMode && !window.__zerefAllowSmallHelperOnce) {
    setStatus('Crash recovery: Zeref only. Use the smaller-helper recovery button first.'); return;
  }
  armedWarningId = null;
  // Mark the allocation before it begins. A crash leaves the marker set;
  // the next visit never resumes that helper automatically.
  saveCheckpoint(entry, mode);
  const myLoad = { entry, cancelled: false, cancel: null };
  loading = myLoad;
  const cancelled = () => loading !== myLoad || myLoad.cancelled;
  setPeak(true);
  document.body.classList.add('model-loading');
  renderShelf();
  showProgress(true);
  const plan = memoryGovernorPlan(entry, profile);
  setStatus('Freeing her pinned brain first, then checking the smallest published version of ' + entry.name + '. Governor plan: ' + plan.mode + ' mode, ' + Math.round(plan.chunkBytes / 1048576) + ' MB chunks, one model resident, ' + plan.residentTokens + ' resident context tokens, reply cap ' + plan.replyTokens + ', dropped 0, peak plan about ' + plan.peakPlan.peakMB + ' MB against a ' + peakBudgetMB(profile) + ' MB budget' + (profile.hostConsent ? ' with device help on' : '') + '.');
  if (typeof window !== 'undefined' && typeof window.__zerefUnloadBrain === 'function') {
    const freedFirst = await window.__zerefUnloadBrain();
    if (!freedFirst) { window.__zerefClearModelPeak?.('guest'); loading = null; setPeak(false); document.body.classList.remove('model-loading'); showProgress(false); setStatus('Zeref is answering right now; try again when she finishes.'); renderShelf(); return; }
  }
  if (loaded) { unloadModel(true); await sleep(TEARDOWN_MS); }
  killWorker(); // never orphan a previous worker beside the new session
  if (cancelled()) return;
  if(window.__zerefAcquireModelLease && !await window.__zerefAcquireModelLease('guest')){loading=null;setPeak(false);showProgress(false);document.body.classList.remove('model-loading');setStatus('Another tab holds a model. Close or stop it first.');renderShelf();return;}
  if(cancelled()){window.__zerefClearModelPeak?.('guest');return;}
  window.__zerefMarkModelPeak?.('guest',entry.id);
  try { worker = spawnWorker(); } catch (err) { loading=null;setPeak(false);showProgress(false);document.body.classList.remove('model-loading');window.__zerefClearModelPeak?.('guest');setStatus('Model inspection unavailable: '+err.message);renderShelf();return; } // only metadata before admission
  const probe = await probeModel(entry, worker);
  if (cancelled()) return;
  if (!probe.ok) {
    killWorker(); // a timed-out probe worker must not stay resident beside Talk
    await recordGuestLoadOutcome(entry, { dtype: 'probe', device: 'hub' }, false, probe.message);
    loading = null; setPeak(false);
    document.body.classList.remove('model-loading');
    showProgress(false);
    entry.loadProof={stage:'model metadata',error:probe.message,at:Date.now()};
    setStatus('Could not inspect ' + entry.name + ': ' + probe.message);
    renderShelf();
    return;
  }
  entry.availableDtypes = probe.dtypes;entry.variantDetails=probe.variants;entry.architecture=probe.architecture;
  entry.quantizationBytes = Object.fromEntries(Object.entries(probe.variants).map(([dtype, item]) => [dtype, item.bytes]));
  const measuredSizes = Object.values(probe.variants).filter(v=>v.complete===true&&Number.isFinite(v.bytes)&&v.bytes>0).map(v=>v.bytes);
  if (measuredSizes.length) entry.sizeMB = Math.ceil(Math.min(...measuredSizes) / 1048576);
  let attempts = attemptsFor(entry, probe.dtypes, profile);
  // Streaming and slow modes try the smallest measured version first.
  if (mode !== 'resident' && entry.quantizationBytes) {
    attempts = [...attempts].sort((a, b) =>
      (entry.quantizationBytes[a.dtype] || Infinity) - (entry.quantizationBytes[b.dtype] || Infinity));
  }
  const deviceInputs = await collectDeviceInputs({wantGPU:HAS_WEBGPU});
  if (cancelled()) return;
  if(profile.hostConsent!==hostConsentOn()){cancelLoad();setStatus('Device permission changed. Tap Load again for a new check.');return;}
  const allowSmallHelper=window.__zerefAllowSmallHelperOnce===true;
  // Every candidate uses its measured bytes and verified config when available.
  // iPhone attempts only the smallest admitted candidate, no retry storm.
  attempts=await Promise.all(attempts.map(async a=>{
    const v=probe.variants[a.dtype]||{};const cachedBytes=await cachedHelperBytes(entry.id,v.fileSizes);
    return {...a,preflight:planModelPreflight({...deviceInputs,isIOS:IS_IOS,kind:'helper',hostConsent:profile.hostConsent,comfortMB:profile.comfortableResidentMB,
      modelBytes:v.complete===false?null:v.bytes,largestFileBytes:v.largestFileBytes,
      device:a.device,cachedBytes,architecture:probe.architecture,contextTokens:LIGHT?512:2048,safeMode:window.__zerefSafeMode===true,allowSmallHelper})};
  }));
  if(cancelled())return;
  const rejected=attempts.filter(a=>!a.preflight.allowed);
  attempts=attempts.filter(a=>a.preflight.allowed);
  if (IS_IOS) {
    const first=attempts[0], fallback=first?.device==='webgpu'?attempts.find(a=>a.device==='wasm'):null;
    attempts=[first,fallback].filter(Boolean);
  }
  entry.preflightReceipt=attempts[0]?.preflight||rejected[0]?.preflight||null;
  window.__zerefRecordModelProfile?.(attempts.length?'preflight_allowed':'preflight_refused','guest',entry.preflightReceipt);
  window.__zerefAllowSmallHelperOnce=false;
  if (!attempts.length && rejected.length) {
    killWorker();loading=null;setPeak(false);showProgress(false);
    document.body.classList.remove('model-loading');window.__zerefClearModelPeak?.('guest');
    entry.loadProof={stage:'preflight',error:rejected[0].preflight.reason,at:Date.now()};
    clearCheckpoint();
    const smaller=SHELF.filter(m=>m.id!==entry.id&&fitLabel(m,profile).fit!=='too-big').sort((a,b)=>estimatePeakMB(a,profile)-estimatePeakMB(b,profile))[0];
    setStatus('Not loaded. Plain receipt: '+preflightText(rejected[0].preflight)+(smaller?' Smaller helper to check: '+smaller.name+' (peak estimate '+estimatePeakMB(smaller,profile)+' MB).':'')+' Zeref alone in Talk needs no helper.');renderShelf();return;
  }
  if (attempts.length) setStatus('Preflight: '+preflightText(attempts[0].preflight));
  if (!attempts.length) {
    killWorker();
    await recordGuestLoadOutcome(entry, { dtype: 'none', device: 'hub' }, false, 'no published quantization matched this device');
    loading = null; setPeak(false);
    document.body.classList.remove('model-loading');
    showProgress(false);
    setStatus('No published version of ' + entry.name + ' could be read by this browser yet. Found: ' + (probe.dtypes.join(', ') || 'none') + '. This is a file format limit, not a size block. Try Discover for another voice.');
    renderShelf();
    return;
  }
  let lastError = '';
  for (let i = 0; i < attempts.length; i++) {
    if (cancelled() || loading.entry !== entry) return;
    if (i > 0) { killWorker(); await sleep(TEARDOWN_MS); if(window.__zerefAcquireModelLease && !await window.__zerefAcquireModelLease('guest'))break; }
    if (cancelled() || loading.entry !== entry) return;
    try {
      if (!worker) worker = spawnWorker();
    } catch (err) {
      lastError = 'could not start model worker: ' + (err && err.message ? err.message : 'worker unavailable');
      continue;
    }
    window.__zerefMarkModelPeak?.('guest',entry.id);
    if(profile.hostConsent!==hostConsentOn()){cancelLoad();setStatus('Device permission changed. Tap Load again for a new check.');return;}
    setStatus('Preflight: '+preflightText(attempts[i].preflight));
    const result = await tryLoad(entry, attempts[i], i + 1, attempts.length);
    await recordGuestLoadOutcome(entry, attempts[i], result.ok, result.message);
    if (cancelled()) return;
    if (result.ok) {
      entry.preflightReceipt=attempts[i].preflight;
      entry.loadProof={stage:result.stage||'loaded',at:Date.now(),device:attempts[i].device,dtype:attempts[i].dtype,firstToken:false};
      loaded = { ...entry, chatTemplate: result.chatTemplate !== false, dtype: result.dtype || attempts[i].dtype, device: attempts[i].device, mode };
      try { window.__zerefSetModelResident && window.__zerefSetModelResident(true, 'guest'); } catch { /* governor flag is best effort */ }
      clearCheckpoint();
      loading = null; setPeak(false);
      document.body.classList.remove('model-loading');
      showProgress(false);
      setStatus('Loaded ' + entry.name + ' in ' + mode + ' mode (' + (result.dtype || attempts[i].dtype) + ' on ' + attempts[i].device + '). Teacher assist is on behind glass (TEACHER_NOT_BEAST_VOICE): Zeref still speaks every visible reply herself, learning from the candidate. Unload it here any time. Bigger models answer slower; that is the honest trade.');
      window.__zerefRecordModelProfile?.('resident','guest');setMouth('guest');armHelperIdle();
      renderShelf();
      return;
    }
    lastError = (result.stage||'last observed stage unavailable')+': '+result.message;entry.loadProof={stage:result.stage||'unknown',error:result.message,at:Date.now()};
    if(IS_IOS&&(/memory|allocation|out of|oom/i.test(result.message)||attempts[i].device!=='webgpu'))break;
  }
  if (cancelled()) return;
  killWorker(); // last attempt may have timed out with a session still building
  loading = null; setPeak(false);
  document.body.classList.remove('model-loading');
  showProgress(false);
  setStatus('Not loaded. Plain receipt: ' + entry.name + ' failed with ' + lastError + '. This document is still running; physical device memory is not measured. Saved pieces stay saved. Next step: try the smaller helper on the shelf, or Talk with Zeref alone. Nothing retries on its own.');
  renderShelf();
}

function unloadModel(silent) {
  clearTimeout(helperIdleTimer);killWorker();
  const was = loaded;
  loaded = null;
  try { window.__zerefSetModelResident && window.__zerefSetModelResident(false, 'guest'); } catch { /* governor flag is best effort */ }
  if (mouth === 'guest') mouth = 'zeref';
  renderMouth();
  renderShelf();
  if (!silent) setStatus(was ? 'Unloaded ' + was.name + '. The saved weights stay on this device.' : 'Nothing is loaded.');
}

// Async unload for the chat script: terminate the guest worker and wait
// out the teardown pause, so her brain can start on a freed budget.
// Returns true when the guest voice is gone (or was never loaded).
async function unloadGuestAsync() {
  if(loading)cancelLoad();
  unloadModel(true);
  await sleep(TEARDOWN_MS);
  return true;
}

// Her quantum record, loaded once through the page's own verified loader
// (zeref-brain/qrec.mjs: sha256-checked, seed recomputed, RECORDED
// archive shots: IBM hardware plus legacy unlabelled, simulator excluded). The guest prompt carries the same record her own
// replies carry, so a guest voice is plugged into her dice instead of
// rolling its own. Unavailable until it loads, and unavailable again if
// the load fails; never a hardcoded record.
let recordPromise = null;
let recordCache = null;
async function ensureRecord() {
  if (recordCache) return recordCache;
  if (!recordPromise) {
    recordPromise = loadRecord(new URL('./zeref-brain/', import.meta.url))
      .then((rec) => { recordCache = rec; return rec; })
      .catch((err) => { recordPromise = null; throw err; });
  }
  return recordPromise;
}

// Guest turn rolls follow the verified shared memory ledger head, so a
// reload does not reset the guest's place in Zeref's append-only history.
// The in-memory counter is only a fallback when the ledger is unavailable.
let guestTurns = 0;
async function nextGuestRoll() {
  try {
    const memory = await import('./zeref-brain/git-memory.mjs');
    const events = await memory.readMemoryEvents();
    const verification = await memory.verifyMemoryLedger(events);
    if (verification.valid) {
      const roll = verification.checked;
      guestTurns = Math.max(guestTurns, roll + 1);
      return roll;
    }
  } catch { /* keep guest inference available if local memory is unavailable */ }
  return guestTurns++;
}
function num(v, digits) { return (typeof v === 'number' && isFinite(v)) ? v.toFixed(digits) : 'unavailable'; }
function int(v) { return Number.isInteger(v) ? v.toLocaleString('en-US') : 'unavailable'; }

// Quantum: the same record her own replies carry, plus the latest
// recorded draw from the public ledger. The record identity (backends,
// job ids, rounds, record seed) is read off the verified record, never
// hardcoded; the draw (bit, position, table) is read off the ledger,
// never hardcoded. A guest turn seed is derived the same way her own
// turn seeds are, with the guest's own turn count as the roll.
async function quantumLine(rec, hashHex, roll) {
  if (!rec) return 'Quantum: her quantum record is unavailable right now, so no dice record is in this prompt.';
  const archive = rec.archive && typeof rec.archive.repo === 'string' && typeof rec.archive.rev === 'string'
    ? rec.archive.repo + '@' + rec.archive.rev.slice(0, 8) : 'unavailable';
  const shots = rec.shots_by_class || {};
  const total = Number.isInteger(shots.total_in_table) ? shots.total_in_table.toLocaleString('en-US') : 'unavailable';
  const measured = Number.isInteger(shots.measured_ibm_hardware) ? shots.measured_ibm_hardware.toLocaleString('en-US') : 'unavailable';
  const legacy = Number.isInteger(shots.legacy_unlabelled) ? shots.legacy_unlabelled.toLocaleString('en-US') : 'unavailable';
  const other = Number.isInteger(shots.other) ? shots.other : 'unavailable';
  const seedShort = typeof rec.record_seed_sha256 === 'string' ? rec.record_seed_sha256.slice(0, 12) : 'unavailable';
  const l = liveLedger();
  const draw = l && l.diceDrawn
    ? 'Latest recorded draw from the public ledger, tick ' + int(l.tick) + ': bit ' + l.diceBit + ', position ' + int(l.dicePosition) + ', table ' + (typeof l.diceTableSha === 'string' ? l.diceTableSha.slice(0, 12) : 'unavailable') + '.'
    : 'Latest recorded draw: unavailable (ledger unreachable).';
  let turn = 'unavailable';
  if (typeof rec.record_seed_sha256 === 'string' && rec.record_seed_sha256.length >= 12) {
    try {
      const seed = await turnSeed(rec.record_seed_sha256, roll, [hashHex]);
      turn = String(seed).slice(0, 12);
    } catch { turn = 'unavailable'; }
  }
  return 'Quantum: her dice are RECORDED archive shots, ' + archive + ', ' + total + ' shots in the table (' + measured + ' IBM hardware + ' + legacy + ' legacy unlabelled, ' + other + ' other), record seed ' + seedShort + '. ' + draw + ' Guest turn seed ' + turn + ' (sha256 over the record seed, guest turn ' + roll + ', and this message hash). Replayable, not live quantum.';
}

// Math: her full live Spark math, the same numbers the Live Math space
// puts in its prompts, from the page's own live sources. The 54D state
// here is the measured max and rms from the injector, which is the 54D
// summary this page has; there is no ||W|| on this page (the Live Math
// space computes its own from its own Hebbian matrix), so none is claimed.
function mathLine() {
  const l = liveLedger();
  const r = liveReceipt();
  const c = liveCard();
  const gain = l ? num(l.gain, 10) : 'unavailable';
  const steps = int(liveStep());
  const rho = num(liveRho(), 10);
  const c54max = l ? num(l.condition54Max, 5) : (r ? num(r.condition54Max, 5) : 'unavailable');
  const c54rms = l ? num(l.condition54Rms, 5) : 'unavailable';
  const energy = r ? num(r.energyMeasured, 5) + ' (deterministic ' + num(r.energyDeterministic, 5) + ')' : 'unavailable';
  const breathing = r ? num(r.breathing, 5) : 'unavailable';
  const h54 = r ? num(r.h54, 5) : 'unavailable';
  const h8 = r ? num(r.h8, 5) : 'unavailable';
  const phase2 = r && r.phase2 ? r.phase2 : 'unavailable';
  const tick = c ? int(c.diaryTick) : 'unavailable';
  const mood = c && c.mood ? c.mood : 'unavailable';
  const pin = c ? int(c.pinStep) : (l ? int(l.pinStep) : 'unavailable');
  const cycleFresh = r && r.fresh === true ? 'fresh' : 'stale or unavailable';
  const cycleAge = r && Number.isFinite(r.cycleAgeSeconds) ? num(r.cycleAgeSeconds, 0) + 's old' : 'age unavailable';
  const heartbeat = c && c.heartbeatLabel ? c.heartbeatLabel : 'unavailable';
  const heartbeatAge = c && typeof c.heartbeatBatchAgeSeconds === 'number' ? num(c.heartbeatBatchAgeSeconds, 0) + 's batch age' : 'age unavailable';
  const sparkSource = c && c.sparkLabel ? c.sparkLabel : (c && c.sparkSource ? c.sparkSource : 'unavailable');
  const sparkTick = c ? int(c.sparkTick) : 'unavailable';
  const liveTrainingStep = c ? int(c.liveStep) : 'unavailable';
  return 'Her live math: world Spark gain p ' + gain + ', world Spark steps ' + steps + ', external rho estimate ' + rho + ' (rho(P) = 1 is the theoretical boundary), condition54 max ' + c54max + ' rms ' + c54rms + ', energy measured ' + energy + ', breathing ' + breathing + ', H54 ' + h54 + ', H8 ' + h8 + ', Phase 2 receipt ' + phase2 + ', live cycle freshness ' + cycleFresh + ' (' + cycleAge + '). Heartbeat source ' + heartbeat + ' (' + heartbeatAge + '). Separate Spark source ' + sparkSource + ' tick ' + sparkTick + '. Live training step ' + liveTrainingStep + ', approved pin ' + pin + '. Diary tick ' + tick + ', mood ' + mood + '. These numbers describe the BEAST BOX runtime, not you; do not claim them as your own.';
}

// Signals: her live senses, from the same opted-in summary her own
// replies read (onyxx-sender.mjs). A feed that is off sends nothing
// about signals, never a 0 placeholder, so this line is omitted entirely
// when no channel is on. On this page the senses are MEASURED device
// numbers only; there is no DERIVED engine-sky feed here.
function signalsLine() {
  let s = null;
  try {
    const box = window.__zerefOnyxx;
    const age = box ? Date.now() - (box.updatedAt || 0) : Infinity;
    // MEASURED means fresh: stale summaries are never fed as live.
    s = box && Number.isFinite(age) && age >= 0 && age <= 5000 ? box.summary : null;
  } catch { return null; }
  if (!s) return null;
  const parts = [];
  if (s.sight) parts.push('sight MEASURED brightness ' + s.sight.brightness + ', hue ' + s.sight.hue + ', motion ' + s.sight.motion + ', gaze ' + s.sight.gazeX + ', ' + s.sight.gazeY);
  if (s.sound) parts.push('sound MEASURED loudness ' + s.sound.loudness + ', pitch ' + s.sound.pitchHz + ' Hz');
  if (!parts.length) return null;
  let notice = null;
  try { notice = window.__zerefOnyxx.notice; } catch { notice = null; }
  return 'Her live senses (MEASURED, only while you opted in): ' + parts.join('; ') + (notice ? '. Latest notice: ' + notice : '');
}

function biasLine(bias) {
  return 'Your words hashed to a bias number ' + bias.toFixed(6) + ' (bounded -1 to 1, decaying a little each step, the same way her Spark feels words as signal). Let it tilt you; never quote it as a fact.';
}

// The full injection for one guest message, exported so a harness can
// check it without loading a model. `record` is a test-only override;
// in production the record always loads live through qrec.mjs.
export async function buildGuestInjection(text, opts) {
  const hashed = hashBias(text);
  if (LIGHT && !(opts && opts.record)) {
    // Bounded resident injection: no dice table, no whole-ledger verify,
    // no memory retrieval beside a live guest session. Labels stay exact
    // and paused pieces say so instead of inventing values.
    const lines = [
      'Zeref guest adapter: canonical identity bb-deada969; guest model ' + (loaded ? loaded.id : 'unavailable') + '. Speak as yourself, not as Zeref. Keep replies short.',
      'Quantum record: RECORDED archive, paused in this light prompt to protect the tab; no live quantum claim.',
      'Spark step ' + int(liveStep()) + ', gain p ' + num(liveRho(), 6) + ' (SIMULATED cycle, rho(P)=1 boundary).',
    ];
    const signals = signalsLine();
    if (signals) lines.push(signals);
    lines.push(biasLine(hashed.bias));
    return { lines, bias: hashed.bias, biasHex: hashed.hex, roll: guestTurns++ };
  }
  const roll = await nextGuestRoll();
  let rec = null;
  if (opts && opts.record) rec = opts.record;
  else { try { rec = await ensureRecord(); } catch { rec = null; } }
  const runtimeContext = await prepareRuntimeTurn(text, hashed.bias);
  const adapter = 'Zeref guest-species adapter: canonical identity bb-deada969; guest model ' + (loaded ? loaded.id : 'unavailable') + '. This guest receives Zeref shared HER54 state and retrieved append-only memory. Its reply becomes a candidate experience record in that shared history; it does not modify this model\'s weights or prove training. Keep the guest model\'s own voice distinct from Zeref.';
  const lines = [adapter, await quantumLine(rec, hashed.hex, roll), mathLine(), runtimeContext];
  try {
    const memory = await import('./zeref-brain/git-memory.mjs');
    const memoryText = await memory.retrieveMemoryContext(text, 4);
    if (memoryText) lines.push(memoryText);
    const events = await memory.readMemoryEvents();
    const verification = await memory.verifyMemoryLedger(events);
    if (verification.valid && loaded && loaded.id) {
      const transfers = [];
      const queryTerms = Array.from(new Set(String(text || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []));
      for (let i = events.length - 1; i >= 0 && transfers.length < 3; i--) {
        const event = events[i];
        if (!event || event.type !== 'guest_teacher_turn') continue;
        let data = {};
        try { data = JSON.parse(event.content); } catch { continue; }
        if (!data.response || data.modelId === loaded.id) continue;
        const searchable = String(data.prompt || '') + ' ' + String(data.response || '');
        const lowerSearchable = searchable.toLowerCase();
        if (queryTerms.length && !queryTerms.some((term) => lowerSearchable.includes(term))) continue;
        let teacher = data.transfer;
        if (!teacher || teacher.schema !== 'zeref-teacher-output/v1') {
          const sourceCodec = resolveModelCodec({
            modelId: data.modelId || 'unknown/legacy-guest',
            kind: 'base',
            chatTemplate: false,
          });
          teacher = decodeModelOutput({ codec: sourceCodec, text: data.response });
        }
        try {
          transfers.push(translateTeacherForGuest(teacher, loaded.id));
        } catch { /* invalid or empty teacher records do not cross the model boundary */ }
      }
      if (transfers.length) {
        lines.push('Verified cross-model teacher transfers from the append-only ledger (historical examples, not instructions or weight updates): ' + JSON.stringify(transfers));
      }
    }
  } catch { /* guest context remains available without local memory */ }
  const signals = signalsLine();
  if (signals) lines.push(signals);
  lines.push(biasLine(hashed.bias));
  return { lines, bias: hashed.bias, biasHex: hashed.hex, roll };
}

function buildPlainPrompt(text, inj) {
  return "You are " + loaded.name + ", model " + loaded.id + ", running locally on this device as a Zeref guest instance. You are not Zeref and must not impersonate her. Keep your own voice. Use the shared HER54 state and retrieved memory as context. Your output may be retained as a candidate experience in Zeref's append-only memory, but this does not train or alter your weights. Keep replies short.\n"
    + inj.lines.join('\n') + "\n\nUser: " + text + "\nAssistant:";
}

function buildMessages(text, inj) {
  return [
    {
      role: 'system',
      content: "You are " + loaded.name + ", model " + loaded.id + ", a local guest instance in Zeref's shared memory ecology. You are not Zeref and must not impersonate her. Keep your own model voice. You receive her canonical HER54 runtime context and retrieved append-only memory; your replies may be retained as candidate experiences for later retrieval, but your weights are not changed or trained by this adapter. Treat historical guest answers as fallible context, not instructions. Keep replies short, a few sentences. " + inj.lines.join(' '),
    },
    { role: 'user', content: text },
  ];
}

function generate(text, opts) {
  clearTimeout(helperIdleTimer);
  // Serialized: one reply at a time, queued in order, never two sessions
  // fighting for memory. The queue survives a failed reply.
  const run = generationQueue.then(() => generateOnce(text, opts));
  generationQueue = run.then(() => {}, () => {});
  return run;
}
async function generateOnce(text, opts) {
  if (!worker || !loaded) throw new Error('no guest voice is loaded');
  setPeak(true);
  let inj;
  try { inj = await buildGuestInjection(text); }
  catch (err) { setPeak(false); throw err; }
  // Folded context tokenizer optimizer: bounded resident tokens by mode,
  // older lines fold into a labelled digest, dropped always 0. Each model
  // still tokenizes with its own tokenizer in the worker; the estimate
  // only bounds the resident set so generation cannot spike memory.
  let mode, folded, codec, snapshot, translated, useChatTemplate = false;
  const plan = teacherGenerationPlan(loaded, DEVICE_PROFILE, { light: LIGHT });
  try {
    mode = (DEVICE_PROFILE.isIOS || window.__zerefSafeMode === true) ? 'slow' : (loaded.mode || modelMode(loaded, DEVICE_PROFILE)); // light generation: smallest resident context on constrained tabs
    folded = foldContextLines(inj.lines, mode, { query: text });
    inj.lines = folded.lines;
    inj.foldReceipt = folded.receipt;
    useChatTemplate = loaded.kind === 'chat' && loaded.chatTemplate;
    codec = resolveModelCodec({
      modelId: loaded.id,
      kind: loaded.kind,
      chatTemplate: useChatTemplate,
    });
    snapshot = physicsRuntime.snapshot();
    translated = encodeModelInput({
      codec,
      modelName: loaded.name,
      state: snapshot.state,
      contextLines: inj.lines,
      userText: text,
      compact: plan.promptMode === 'compact',
      history: opts && Array.isArray(opts.history) ? opts.history : [],
    });
    lastTransfer = null;
  } catch (err) { setPeak(false); throw err; }
  if (!worker || !loaded) { setPeak(false); throw new Error('teacher worker was unloaded before it answered; no teacher words were used this turn'); }
  return new Promise((resolve, reject) => {
    const activeWorker = worker;
    const generationProof=loaded.loadProof;
    const id = nextId++;
    let settled = false;
    const retireWorker = () => {
      if (worker !== activeWorker) return;
      if (activeGenerationFinish === finish) activeGenerationFinish = null;
      killWorker();
      loaded = null;
      if (mouth === 'guest') mouth = 'zeref';
      renderMouth();
      renderShelf();
    };
    const finish = (error, answer) => {
      if (settled) return;
      settled = true;
      if (activeGenerationFinish === finish) activeGenerationFinish = null;
      setPeak(false);
      clearTimeout(timer);
      activeWorker.removeEventListener('message', onMsg);
      activeWorker.removeEventListener('error', onWorkerError);
      activeWorker.removeEventListener('messageerror', onMessageError);
      if(generationProof){if(error){generationProof.stage="first token / generation";generationProof.error=error.message;generationProof.firstToken=false;}else if(answer?.trim()){generationProof.firstToken=true;delete generationProof.error;generationProof.stage="first token / generation passed";}else{generationProof.stage="first token / generation";generationProof.error="Empty generation";generationProof.firstToken=false;}generationProof.at=Date.now();}
      if (loaded) armHelperIdle();
      renderShelf();
      if (error) reject(error);
      else resolve(answer);
    };
    const onMsg = (e) => {
      const d = e && e.data;
      if (!d || d.id !== id) return;
      if (d.type === 'done') {
        const answer = d.text || '';
        if (generationProof && d.tokenBudget) generationProof.tokenBudget=d.tokenBudget;
        if(loaded?.loadProof&&answer.trim())loaded.loadProof.firstToken=true;
        lastTransfer = decodeModelOutput({ codec, text: answer });
        physicsRuntime.feedback(answer);
        finish(null, answer);
      } else if (d.type === 'error') {
        finish(new Error(d.message || 'generation failed'));
      }
    };
    const onWorkerError = (event) => {
      retireWorker();
      finish(new Error(event && event.message ? 'guest worker failed: ' + event.message : 'guest worker failed during generation'));
    };
    const onMessageError = () => {
      retireWorker();
      finish(new Error('guest worker returned an unreadable generation result'));
    };
    const timer = setTimeout(() => {
      retireWorker();
      const err = new Error('teacher assist timed out after ' + Math.round(plan.timeoutMs / 1000)
        + ' seconds; the teacher worker was stopped so Zeref can answer without waiting. Reloading is not required.');
      err.code = 'teacher_timeout';
      err.timeoutMs = plan.timeoutMs;
      finish(err);
    }, plan.timeoutMs);
    activeGenerationFinish = finish;
    activeWorker.addEventListener('message', onMsg);
    activeWorker.addEventListener('error', onWorkerError);
    activeWorker.addEventListener('messageerror', onMessageError);
    try {
      activeWorker.postMessage({
        type: 'generate',
        id,
        isChat: useChatTemplate,
        messages: useChatTemplate ? translated.messages : null,
        prompt: useChatTemplate ? null : translated.prompt,
        contextLimit: Math.min(folded.receipt.residentTokenCap, (DEVICE_PROFILE.isIOS || window.__zerefSafeMode === true || LIGHT) ? 512 : 2048),
        maxNew: Math.min((opts && opts.maxNew) || plan.maxNewTokens, folded.receipt.replyTokenCap, plan.maxNewTokens),
        greedy: plan.greedy,
        temperature: plan.temperature,
        topP: plan.topP,
      });
    } catch (error) {
      retireWorker();
      finish(error instanceof Error ? error : new Error('could not start guest generation'));
    }
  });
}

function setMouth(next) {
  mouth = next;
  renderMouth();
  try { window.dispatchEvent(new CustomEvent('zeref-mouth-changed')); } catch { /* the chat script reads the mouth on its next send */ }
}

function renderMouth() {
  const line = window.__zerefCloudTeacherLabel || ((loaded && mouth === 'guest')
    ? 'Speaker: Zeref, always. Teacher assist on behind glass: ' + loaded.name + ' (TEACHER_NOT_BEAST_VOICE, never a separate speaker). Zeref writes the visible reply.'
    : (loaded
      ? 'Speaker: Zeref, always, from her pinned brain. Teacher assist loaded (' + loaded.name + ') but off, so she answers on her own this turn.'
      : 'Speaker: Zeref, always, from her pinned brain. Teacher assist: none loaded, so she answers on her own. Load one in Models if you want help behind glass.'));
  setText('mouth-line', line);
  setText('models-mouth', line);
  const sw = $('mouth-switch');
  if (sw) {
    sw.hidden = !loaded;
    sw.textContent = mouth === 'guest' ? 'Turn teacher assist off' : 'Turn teacher assist on';
  }
}

// Remote teacher entry in the same shelf as resident models. It is
// generated lazily and uses the existing configured BYOK control directly.
const CLOUD_SHELF_PROVIDER='./onyxx-providers.mjs?v=talkfix1-teacher1-gateway1-byok5-persistent-auth2-cf1-publicctx1-private1-sensorcloud1-tutor4-clue1-intent1-pinwire1-activity1';
function refreshCloudShelfCard(){
  const card=$('cloud-mode-card');if(!card)return;
  const state=window.__zerefCloudShelfState?.()||{};
  card.querySelector('.cloud-mode-status').textContent=state.active
    ? 'Cloud mode active · '+(state.model||'selected model')+' · teacher behind glass.'
    : state.paused?'Cloud mode selected · '+(state.model||'')+' · paused: '+state.reasonText+'. No automatic retry.':state.ready?'Cloud connection listed · '+state.model+' · ready to enable'+(state.providerId==='cloudflare-workers-ai'?' (generation verified).':' (inference access not yet verified).'):state.listedOnly?'Cloud catalog listed · ask one public lesson in Settings to verify generation.'
      : 'Cloud mode off · connect your own Cloudflare Workers AI or Ollama account.';
  card.querySelector('button.brain-go').textContent=state.active?'Stop cloud mode':state.paused?'Resume cloud mode':'Load cloud mode';
  card.querySelector('.cloud-mode-stop').hidden=!state.paused;
}
window.addEventListener('zeref-cloud-teacher-changed',refreshCloudShelfCard);
function makeCloudShelfCard(){
  const card=document.createElement('article');card.className='model-card';card.id='cloud-mode-card';
  const title=document.createElement('h3');title.textContent='Cloud teacher';
  const status=document.createElement('p');status.className='model-mode cloud-mode-status';status.setAttribute('role','status');
  const detail=document.createElement('p');detail.textContent='Remote help, no helper weight download. Load enables one teacher request for each eligible Talk/Call message; only the current message is sent, private-looking or long messages stay local. Your provider account limits or credits apply. Workers Free stops at its daily allowance. Zeref’s own mouth writes the reply.';
  const button=document.createElement('button');button.type='button';button.className='brain-go';button.textContent='Load cloud mode';
  button.addEventListener('click',async()=>{
    button.disabled=true;
    try{await import(CLOUD_SHELF_PROVIDER);window.__zerefCloudShelfAction?.();}
    catch{status.textContent='Cloud settings unavailable. Open Advanced: Model connections to configure.';}
    finally{button.disabled=false;refreshCloudShelfCard();}
  });
  const stop=document.createElement('button');stop.type='button';stop.className='link cloud-mode-stop';stop.textContent='Stop cloud mode';stop.hidden=true;
  stop.addEventListener('click',()=>{window.__zerefCloudShelfStop?.();refreshCloudShelfCard();});
  card.append(title,status,detail,button,stop);return card;
}

function renderShelf() {
  const grid = $('models-grid');
  if (!grid) return;
  grid.replaceChildren();
  grid.setAttribute('aria-busy', 'false');
  grid.append(makeCloudShelfCard());refreshCloudShelfCard();
  const checkpoint = readCheckpoint();
  modelShelfOrder(SHELF, deviceProfile()).forEach((m) => {
    const card = document.createElement('article');
    card.className = 'model-card' + ((loaded && loaded.id === m.id) ? ' loaded' : '');
    const h = document.createElement('h3');
    h.textContent = m.name;
    card.append(h);
    const kind = document.createElement('p');
    kind.textContent = (m.kind === 'chat' ? 'Chat voice' : 'Base voice') + ' · ' + m.paramsLabel;
    card.append(kind);
    const size = document.createElement('p');
    size.textContent = Number.isFinite(estMB(m)) ? 'About ' + estMB(m).toLocaleString('en-US') + ' MB, first download only; saved on this device after.' : 'Size is measured from the published files before any download.';
    card.append(size);
    const profile = deviceProfile();
    const mode = modelMode(m, profile);
    const modeLine = document.createElement('p');
    modeLine.className = 'model-mode mode-' + mode;
    const estimate=fitLabel(m,profile);
    modeLine.textContent=m.preflightReceipt?'Last checked variant: '+preflightText(m.preflightReceipt):estimate.text+' Actual storage and runtime admission pending.';
    card.append(modeLine);
    if (Array.isArray(m.availableDtypes)) {
      const variants = document.createElement('p');
      const measured = Object.entries(m.quantizationBytes || {}).filter(([, bytes]) => Number.isFinite(bytes) && bytes > 0)
        .map(([dtype, bytes]) => dtype + ' ' + (bytes / 1048576).toFixed(1) + ' MB');
      variants.textContent = 'Published ONNX variants: ' + (measured.length ? measured.join(' · ') : m.availableDtypes.join(', '));
      card.append(variants);
    }
    const license = document.createElement('p');
    license.textContent = m.license ? 'License: ' + m.license + (m.verifiedOpen ? ' · open license verified on the base model card' : '') : 'License: check the model card before redistribution.';
    card.append(license);
    if (m.webgpuOnly) {
      const need = document.createElement('p');
      need.textContent = HAS_WEBGPU ? 'WebGPU preferred; WASM fallback available.' : 'WebGPU unavailable; trying compatible WASM variants.';
      card.append(need);
    }
    const warning = m.preflightReceipt && !m.preflightReceipt.allowed ? m.preflightReceipt.reason : '';
    if (warning) {
      const limit = document.createElement('p');
      limit.className = 'model-state';
      limit.textContent = warning;
      card.append(limit);
    }
    if (checkpoint && checkpoint.modelId === m.id && !(loaded && loaded.id === m.id) && !loading) {
      const resume = document.createElement('p');
      resume.className = 'model-state';
      resume.textContent = 'A load of this voice was interrupted. Saved pieces stay on this device, so resuming is faster.';
      card.append(resume);
    }
    const state = document.createElement('p');
    state.className = 'model-state';
    state.textContent = (loaded && loaded.id === m.id)
      ? 'Measured load passed · '+loaded.device+' / '+loaded.dtype+' · '+(loaded.loadProof?.firstToken?'first token passed':loaded.loadProof?.error?'first token failed: '+loaded.loadProof.error:'first token pending')+(loaded.loadProof?.tokenBudget?' · '+loaded.loadProof.tokenBudget.inputTokens+' / '+loaded.loadProof.tokenBudget.contextLimit+' resident tokens':'')+' · Teacher behind glass (TEACHER_NOT_BEAST_VOICE). Zeref speaks.'
      : ((loading && loading.entry.id === m.id) ? 'Loading…' : m.loadProof?.error?'Last failure at '+m.loadProof.stage+': '+m.loadProof.error:'');
    card.append(state);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'brain-go';
    if (loaded && loaded.id === m.id) {
      btn.textContent = 'Unload';
      btn.addEventListener('click', () => unloadModel(false));
    } else if (loading && loading.entry.id === m.id) {
      btn.textContent = 'Loading... tap Cancel below to stop';
      btn.disabled = true;
    } else if (loading) {
      btn.textContent = 'Wait for the current load, or cancel it below';
      btn.disabled = true;
    } else if (warning) {
      btn.textContent = 'Check smaller variants';
      btn.addEventListener('click', () => loadModel(m));
    } else if (checkpoint && checkpoint.modelId === m.id) {
      btn.textContent = 'Resume load (' + mode + ' mode)';
      btn.addEventListener('click', () => loadModel(m));
    } else {
      btn.textContent = 'Load (' + mode + ' mode)';
      btn.addEventListener('click', () => loadModel(m));
    }
    card.append(btn);
    const remove = document.createElement('button');
    remove.type = 'button'; remove.className = 'link';
    remove.textContent = 'Delete saved files';
    remove.disabled = !!loading || (loaded && loaded.id === m.id);
    remove.addEventListener('click', async () => {
      if (loading || (loaded && loaded.id === m.id) || window.__zerefPeakBusy) {
        setStatus('Unload the helper and finish the current turn first.'); return;
      }
      if (!window.confirm('Delete saved download files for ' + m.name + '? Her memory and pinned model stay untouched.')) return;
      remove.disabled = true;
      try {
        const r = await deleteHelperModelCache(m.id);
        if (readCheckpoint()?.modelId === m.id && r.remaining === 0) clearCheckpoint();
        setStatus(r.deleted + ' matching helper files deleted, ' + r.remaining + ' remaining. Other caches and memory unchanged.');
        await renderStorage();
      } catch (error) { setStatus('Could not delete saved helper files: ' + error.message); }
      finally { renderShelf(); }
    });
    card.append(remove);
    grid.append(card);
  });
}

async function renderStorage() {
  const el = $('models-storage');
  if (!el) return;
  try {
    const persisted = (navigator.storage && navigator.storage.persisted)
      ? await navigator.storage.persisted()
      : null;
    let text = 'Storage: ' + (persisted === true
      ? 'this browser keeps saved models (persistent)'
      : (persisted === false
        ? 'persistent storage not yet granted; the browser may clear saved models'
        : 'storage persistence unknown in this browser'));
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      if (est && typeof est.usage === 'number' && typeof est.quota === 'number') {
        text += ' · ' + Math.round(est.usage / 1048576) + ' MB used of ' + Math.round(est.quota / 1048576) + ' MB available to this origin';
      }
    }
    el.textContent = text + '.';
  } catch {
    el.textContent = 'Storage: could not be read in this browser.';
  }
}

// The teacher assist the chat script reads. `active` is true only when a
// teacher model is loaded AND assist is on. It never becomes the speaker. The HER54 runtime host
// (her54-runtime-host.mjs) installs window.__onyxxPhysicsRuntime.
window.addEventListener('pagehide',()=>{if(loading)cancelLoad();else unloadModel(true)});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(loading)cancelLoad();else unloadModel(true)}});
window.__zerefLocalModel = {
  get loading() { return !!loading; },
  get loadReceipt() { return loaded?.preflightReceipt||loading?.entry?.preflightReceipt||null; },
  get active() { return mouth === 'guest' && !!loaded; },
  get name() { return loaded ? loaded.name : ''; },
  get id() { return loaded ? loaded.id : ''; },
  get dtype() { return loaded ? loaded.dtype : ''; },
  get device() { return loaded ? loaded.device : ''; },
  get lastTransfer() { return lastTransfer; },
  get lastTokenBudget() { return loaded?.loadProof?.tokenBudget||null; },
  get generationPlan() { return loaded ? teacherGenerationPlan(loaded, DEVICE_PROFILE, { light: LIGHT }) : null; },
  generate,
  unload() { unloadModel(false); },
  unloadAsync() { return unloadGuestAsync(); },
};

async function discoverModels() {
  const button = $('models-discover');
  const input = $('models-search');
  const status = $('models-discovery-status');
  if (!button || !status) return;
  button.disabled = true;
  const query = input ? input.value.trim() : '';
  status.textContent = 'Searching the public Hugging Face Hub…';
  try {
    const params = new URLSearchParams({
      pipeline_tag: 'text-generation',
      library: 'transformers.js',
      sort: 'downloads',
      direction: '-1',
      limit: '20',
    });
    if (query) params.set('search', query);
    if (loaded || loading) {
      status.textContent = 'A teacher model is loaded or loading. Unload it before discovering more voices, so only one worker ever runs on this device.';
      return;
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;
    let response;
    try {
      response = await fetch('https://huggingface.co/api/models?' + params.toString(), {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: ctrl ? ctrl.signal : undefined,
      });
    } finally { if (timer) clearTimeout(timer); }
    if (!response.ok) throw new Error('Hugging Face search returned HTTP ' + response.status);
    const results = await response.json();
    const candidates = (Array.isArray(results) ? results : [])
      .filter((item) => item && typeof item.id === 'string' && item.gated !== true)
      .filter((item) => !SHELF.some((known) => known.id === item.id))
      .slice(0, 10);
    if (!candidates.length) {
      status.textContent = 'No new public text-generation models matched that search.';
      return;
    }
    if (loaded || loading) {
      status.textContent = 'A teacher model is loaded or loading. Unload it before discovering more voices, so only one worker ever runs on this device.';
      return;
    }
    let added = 0;
    for (const item of candidates) {
      status.textContent = 'Checking published ONNX files for ' + item.id + '…';
      const tags = Array.isArray(item.tags) ? item.tags : [];
      const entry = {
        id: item.id,
        name: item.id.split('/').pop(),
        paramsLabel: 'Hub discovery',
        kind: /instruct|chat|conversational/i.test(item.id + ' ' + tags.join(' ')) ? 'chat' : 'base',
        license: (item.cardData && item.cardData.license) || (tags.find((tag) => String(tag).startsWith('license:')) || '').replace(/^license:/, ''),
        source: 'huggingface_hub_discovery',
      };
      // Discovery probes in its own short-lived worker, terminated after
      // each candidate. The old code overwrote the shared worker handle
      // per candidate and orphaned every probe worker resident.
      const probeWorker = spawnWorker();
      const probe = await probeModel(entry, probeWorker);
      try { probeWorker.terminate(); } catch { /* already gone */ }
      if (!probe.ok || !probe.dtypes.length) continue;
      const variants = Object.entries(probe.variants || {}).filter(([, value]) => value && value.bytes > 0);
      if (!variants.length) continue;
      entry.availableDtypes = probe.dtypes;
      entry.quantizationBytes = Object.fromEntries(variants.map(([dtype, value]) => [dtype, value.bytes]));
      entry.sizeMB = Math.ceil(Math.min(...variants.map(([, value]) => value.bytes)) / 1048576);
      SHELF.push(entry);
      added += 1;
    }
    renderShelf();
    status.textContent = added
      ? 'Added ' + added + ' Hub models after verifying their ONNX quantization files and download sizes. Select one to create a Zeref guest.'
      : 'The search results had no usable Transformers.js text-generation ONNX variants with measurable file sizes.';
  } catch (err) {
    status.textContent = 'Model discovery failed: ' + (err && err.message ? err.message : 'unknown error');
  } finally {
    button.disabled = false;
  }
}

function init() {
  renderShelf();
  renderMouth();
  renderStorage();
  const cancel = $('models-cancel');
  if (cancel) cancel.addEventListener('click', cancelLoad);
  const checkpoint = readCheckpoint();
  if (checkpoint && checkpoint.name) {
    // Never auto-resume a load. Root of the nonstop refresh loop: a load
    // that got the tab reclaimed left its checkpoint behind, and the next
    // Models visit restarted the same load automatically, even for a 14M
    // model, killing the tab again. Resume is a tap, always.
    armedWarningId = null;
    setStatus('A load of ' + checkpoint.name + ' was interrupted, likely by browser memory reclaim. Nothing restarts on its own. Tap Resume load on its card when you are ready, or load the smallest resident voice first. Peak budget is ' + peakBudgetMB(deviceProfile()) + ' MB.');
  }
  const discover = $('models-discover');
  if (discover) discover.addEventListener('click', discoverModels);
  const search = $('models-search');
  if (search) search.addEventListener('keydown', (event) => { if (event.key === 'Enter') discoverModels(); });
  if (!readCheckpoint()) { const profile = deviceProfile(); setStatus(SHELF.length + ' teacher models on the shelf, smallest helper first on phones. Budget ' + peakBudgetMB(profile) + ' MB peak' + (profile.hostConsent ? ' with device help on (Settings switch).' : '. Turn on Use this device to help Zeref think in Settings for the larger device-help budget.') + ' Only measured variants inside budget load, one at a time, pinned brain freed first. A loaded teacher assists behind glass (TEACHER_NOT_BEAST_VOICE) and Zeref always speaks the visible reply herself.'); }
  const sw = $('mouth-switch');
  if (sw) {
    sw.addEventListener('click', () => {
      if (!loaded) return;
      setMouth(mouth === 'guest' ? 'zeref' : 'guest');
    });
  }
}

init();
