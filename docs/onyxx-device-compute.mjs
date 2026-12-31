// Opt-in device compute for Zeref (Cory steering 2026-12-19).
// Default OFF. Nothing runs until the user taps the toggle, nothing runs
// after the page closes, and no data leaves the device from this module.
// Work is bounded: a small worker pool, chunked tasks with progress and
// cancel, checkpointed so an interrupted task can resume. The page never
// refreshes for compute. WebGPU is probed honestly; WASM threads are used
// by model workers when the runtime supports them. Battery and thermal
// state come from navigator APIs where they exist, else Unavailable.

import {deviceBudget,collectDeviceInputs,deviceHostConsent,DEVICE_HOST_KEY} from './model-preflight.mjs?v=profile2';
export const DEVICE_COMPUTE_KEY = DEVICE_HOST_KEY;
export const DEVICE_COMPUTE_CHECKPOINT_KEY = 'zeref-device-compute-checkpoint-v1';
export const MAX_WORKERS = 4;
export const MAX_TASK_CHUNKS=128;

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
    return { enabled: deviceHostConsent(storage), consentedAt: parsed.consentedAt || null };
  } catch { return { enabled: false, consentedAt: null }; }
}

export function setDeviceComputeConsent(storage, enabled, now = new Date()) {
  const record = { enabled: enabled === true, consentedAt: enabled ? now.toISOString() : null };
  if(!enabled&&typeof window!=='undefined')window.__zerefDeviceHelpRevoked=true;
  try { storage.setItem(DEVICE_COMPUTE_KEY, JSON.stringify(record)); } catch { return {...deviceComputeConsent(storage),saved:false}; }
  if(enabled&&typeof window!=='undefined')window.__zerefDeviceHelpRevoked=false;
  return {...deviceComputeConsent(storage),saved:true};
}

export async function probeDeviceCompute(nav = globalThis.navigator) {
  const out = {
    hardwareConcurrency: (nav && nav.hardwareConcurrency) || null,
    workers: workerPoolSize(nav && nav.hardwareConcurrency),
    webgpu: 'Unavailable',
    wasmThreads: globalThis.crossOriginIsolated === true && typeof SharedArrayBuffer !== 'undefined' ? 'available' : 'Unavailable',
    battery: 'Unavailable',
    thermal: 'Unavailable',
  };
  const bounded=async p=>{let t;try{return await Promise.race([Promise.resolve(p),new Promise(r=>{t=setTimeout(()=>r(null),1500)})])}finally{clearTimeout(t)}};
  try {
    if (nav && nav.gpu && typeof nav.gpu.requestAdapter === 'function') {
      const adapter = await bounded(nav.gpu.requestAdapter());
      out.gpuMaxBuffer=Number.isFinite(adapter?.limits?.maxBufferSize)?adapter.limits.maxBufferSize:null;
      out.gpuMaxStorageBinding=Number.isFinite(adapter?.limits?.maxStorageBufferBindingSize)?adapter.limits.maxStorageBufferBindingSize:null;
      out.webgpu = adapter ? 'available' : 'Unavailable';
    }
  } catch { out.webgpu = 'Unavailable'; }
  try {
    if (nav && typeof nav.getBattery === 'function') {
      const b = await bounded(nav.getBattery());if(!b)return out;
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
    this.pending=new Set();
    this.running=false;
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
    for(const finish of [...this.pending])finish(new Error("Device work stopped"));
    this.workers.forEach((w) => { try { w.terminate(); } catch { /* already gone */ } });
    this.workers = [];
  }

  runChunk(worker, kind, payload) {
    return new Promise((resolve,reject)=>{
      const id=Math.random().toString(36).slice(2);
      let settled=false;
      const finish=(error,result)=>{
        if(settled)return;settled=true;this.pending.delete(finish);
        worker.removeEventListener('message',onMsg);
        worker.removeEventListener('error',onError);
        if(error)reject(error);else resolve(result);
      };
      const onMsg=e=>{if(e.data?.id===id)finish(e.data.ok?null:new Error(e.data.error),e.data.result)};
      const onError=e=>finish(new Error(e.message||'Device worker failed'));
      this.pending.add(finish);
      worker.addEventListener('message',onMsg);
      worker.addEventListener('error',onError);
      try{worker.postMessage({id,kind,payload})}catch(e){finish(e)}
    });
  }

  // chunks: array of payloads for one kind. Returns results in order.
  async run(kind, chunks, { resumeFrom = 0, priorResults = [] } = {}) {
    if(this.running)throw new Error('Device work already running');
    if(!Array.isArray(chunks)||chunks.length>MAX_TASK_CHUNKS||priorResults.length>MAX_TASK_CHUNKS||chunks.some(x=>JSON.stringify(x).length>65536))throw new Error('Submit bounded batches of at most 128 small chunks.');
    if(globalThis.window?.__zerefPeakBusy||globalThis.window?.__zerefDeviceRuntimeStatus?.().modelResident||globalThis.document?.hidden)return {status:'busy',results:priorResults,nextChunk:resumeFrom};
    if(!deviceComputeConsent(this.storage).enabled)return {status:'denied',results:[],nextChunk:resumeFrom};
    this.cancelled = false;this.running=true;
    const poolSize = Math.min(workerPoolSize(
      typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : 2), chunks.length || 1);
    this.workers = [];
    const results = [...priorResults];
    let next=resumeFrom;
    try {
      for(let i=0;i<poolSize;i++)this.workers.push(this.workerFactory());
      for(let offset=resumeFrom;offset<chunks.length;offset+=poolSize){
        if(this.cancelled||!deviceComputeConsent(this.storage).enabled){
          this.saveCheckpoint({kind,nextChunk:next,totalChunks:chunks.length,results,savedAt:new Date().toISOString()});
          return {status:'cancelled',results,nextChunk:next};
        }
        // Pure chunks are parallel, but results/checkpoints enter the
        // completed prefix in source order, without changing model weights.
        const batch=chunks.slice(offset,offset+poolSize);
        const done=await Promise.all(batch.map((payload,j)=>this.runChunk(this.workers[j],kind,payload)));
        for(let j=0;j<done.length;j++){
          results[offset+j]=done[j];next=offset+j+1;
          this.saveCheckpoint({kind,nextChunk:next,totalChunks:chunks.length,results,savedAt:new Date().toISOString()});
          this.onProgress({done:next,total:chunks.length});
        }
      }
      this.clearCheckpoint();
      return { status: 'done', results, nextChunk: chunks.length };
    } catch(error){
      if(!this.cancelled)throw error;
      this.saveCheckpoint({kind,nextChunk:next,totalChunks:chunks.length,results,savedAt:new Date().toISOString()});
      return {status:'cancelled',results,nextChunk:next};
    } finally {
      this.running=false;
      for(const finish of [...this.pending])finish(new Error('Device work ended'));
      this.workers.forEach((w) => { try { w.terminate(); } catch { /* already gone */ } });
      this.workers = [];
    }
  }
}

// These are curriculum domains, not evaluation questions or answers.
export const WORLD_STUDY_DOMAINS=Object.freeze(['reading and grammar','arithmetic and geometry','plants and animals','weather and Earth','stars and planets','matter and chemistry','energy and physics','history and geography','computers and logic','art and poetry','health and safety','civics and cooperation','everyday conversations','observing and uncertainty']);
export const DEVICE_STUDY_KEY='zeref-device-study-domains-v1';
export async function prepareDeviceStudy(runner,seen=[],clock=()=>performance.now()){
  const prior=Array.isArray(seen)?seen.filter(t=>WORLD_STUDY_DOMAINS.includes(t)).slice(-WORLD_STUDY_DOMAINS.length):[];
  const at=clock();
  const r=await runner.run('novelty',[{topics:[...WORLD_STUDY_DOMAINS],seen:prior}]);
  if(r.status!=='done')return null;
  const scores=r.results?.[0]?.scores;
  if(!Array.isArray(scores)||scores.length!==WORLD_STUDY_DOMAINS.length||scores.some(x=>!Number.isFinite(x)||x<0||x>1))throw Error('Device novelty worker result invalid');
  // Measure actual worker results against the existing pure implementation.
  if(scores.some((x,i)=>Math.abs(x-noveltyScore(WORLD_STUDY_DOMAINS[i],prior))>1e-12))throw Error('Device novelty worker parity failed');
  const order=scores.map((value,i)=>({value,i,last:prior.lastIndexOf(WORLD_STUDY_DOMAINS[i])})).sort((a,b)=>b.value-a.value||a.last-b.last||a.i-b.i);
  return {schema:'zeref-device-study-proposal/v1',label:'DERIVED',topic:WORLD_STUDY_DOMAINS[order[0].i],scores,workerTasks:1,elapsedMs:Math.max(0,clock()-at),trainingStatus:'candidate_not_trained',parityVerified:true};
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
    let storage=null;try{storage=window.localStorage}catch{}
    const runner = new DeviceComputeRunner({
      storage,
      onProgress: ({ done, total }) => {
        if (progress) progress.textContent = 'Device compute progress: ' + done + ' of ' + total + ' pieces done. The page did not refresh.';
      },
    });
    let consent=deviceComputeConsent(storage),facts=null,probe=null,proposal=null,planning=false,planAt=0;
    let studied=[];try{studied=JSON.parse(storage?.getItem(DEVICE_STUDY_KEY)||'[]');}catch{}
    if(!Array.isArray(studied))studied=[];
    const eligible=()=>deviceComputeConsent(storage).enabled&&!document.hidden&&!window.__zerefSafeMode&&!window.__zerefPeakBusy&&!window.__zerefModelResident&&!window.__zerefDeviceRuntimeStatus?.().modelResident&&!!probe&&governorAllows(probe).allowed&&!facts?.saveData;
    async function idleStudy(){
      if(!eligible()||planning||proposal||Date.now()-planAt<30000)return;
      planAt=Date.now();planning=true;
      try{const result=await prepareDeviceStudy(runner,studied);if(result&&eligible()){proposal=result;window.__zerefDeviceStudyReceipt=result;}}
      catch(e){if(progress)progress.textContent='Device study proposal unavailable; local conversation unaffected.';}
      finally{planning=false;paint();}
    }
    window.__zerefTakeDeviceStudyProposal=()=>{
      if(!proposal||!deviceComputeConsent(storage).enabled)return null;
      const result=proposal;proposal=null;studied=[...studied.filter(t=>t!==result.topic),result.topic].slice(-WORLD_STUDY_DOMAINS.length);
      try{storage?.setItem(DEVICE_STUDY_KEY,JSON.stringify(studied));}catch{}
      paint();return result;
    };
    const paint=()=>{
      consent=deviceComputeConsent(storage);
      toggle.textContent='Use this device to help Zeref think: '+(consent.enabled?'on':'off');
      toggle.setAttribute('aria-pressed',String(consent.enabled));
      if(!status)return;
      const live=window.__zerefDeviceRuntimeStatus?.()||{};
      const route=live.helperDevice?live.helper+' / '+live.helperDevice.toUpperCase():live.brain?'Zeref / WASM CPU':live.brainLoading||live.helperLoading?'Model loading':'No model resident';
      const budget=facts?deviceBudget({...facts,hostConsent:consent.enabled}):null;
      const ram=Number.isFinite(facts?.deviceMemory)?facts.deviceMemory+' GiB coarse device report':'physical free RAM unavailable';
      const quota=Number.isFinite(facts?.quota)&&Number.isFinite(facts?.usage)?Math.floor(facts.usage/1048576)+' / '+Math.floor(facts.quota/1048576)+' MiB origin storage':'storage quota unavailable';
      const cap=probe?'CPU: '+(probe.hardwareConcurrency||'Unavailable')+' reported logical processors, up to '+probe.workers+' auxiliary workers, '+runner.workers.length+' active. WebGPU adapter: '+probe.webgpu+(Number.isFinite(probe.gpuMaxBuffer)?' (max buffer '+Math.floor(probe.gpuMaxBuffer/1048576)+' MiB)':'')+'. WASM threads: '+probe.wasmThreads+'. Battery: '+probe.battery+'. Thermal: '+probe.thermal+'. Governor: '+governorAllows(probe).reason+'.':'Checking browser capabilities.';
      status.textContent=(consent.enabled?'On for this device, only while a page is open.':'Off: extra device help is disabled. Explicit Wake/Talk may still use the normal bounded budget.')+' '+route+'. '+(budget===null?'RAM budget checking':budget+' MiB policy budget')+', '+ram+'. Last storage check: '+quota+'. '+cap+(live.plan?.peakMB?' Last model peak estimate '+live.plan.peakMB+' MiB.':'')+(live.stopPending?' Release pending until the reply finishes.':'')+(proposal?' Device study proposed: '+proposal.topic+' · '+proposal.workerTasks+' measured CPU task · '+Math.round(proposal.elapsedMs)+' ms (not trained).':'');
      // Checkpoints require their original producer to supply input again.
      if(resumeBtn)resumeBtn.hidden=true;
    };
    window.__zerefDeviceCompute={run:async(kind,chunks,opts)=>{const guard=governorAllows(probe);if(!guard.allowed||facts?.saveData)return {status:'denied',reason:guard.allowed?'Data saver is on':guard.reason};const task=runner.run(kind,chunks,opts);paint();try{return await task}finally{paint()}},stop:()=>stop(),pauseForModel:()=>runner.cancel(),get activeWorkers(){return runner.workers.length}};
    async function refresh(){
      [probe,facts]=await Promise.all([probeDeviceCompute(),collectDeviceInputs()]);
      paint();void idleStudy();
    }
    async function stop(){
      runner.cancel();proposal=null;window.__zerefDeviceStudyReceipt=null;
      if(progress)progress.textContent='Stopping device work and releasing model sessions. Saved history stays.';
      try{
        await window.__zerefStopFaceMapping?.();
        const receipt=await window.__zerefStopDeviceModels?.();
        if(progress)progress.textContent=receipt?.pending?receipt.reason:receipt?.reason||'Auxiliary workers stopped. No model controller is active on this page.';
      }catch(e){if(progress)progress.textContent='Model release not confirmed: '+e.message;}
      paint();
    }
    toggle.addEventListener('click',async()=>{
      const desired=!deviceComputeConsent(storage).enabled;
      const result=setDeviceComputeConsent(storage,desired);consent=result;
      if(!desired)await stop();
      if((result.saved===false||result.enabled!==desired)&&progress)progress.textContent='Permission could not be saved in browser storage.';
      await refresh();
    });
    if(cancelBtn)cancelBtn.addEventListener('click',stop);
    window.addEventListener('storage',event=>{
      if(event.key===DEVICE_COMPUTE_KEY){if(!deviceComputeConsent(storage).enabled)void stop();else paint();}
    });
    if(resumeBtn)resumeBtn.addEventListener('click',()=>{if(progress)progress.textContent='Saved work waits for its original task to resume.'});
    const timer=setInterval(()=>{if(!document.hidden&&!toggle.closest('[hidden]'))paint()},1000);
    const studyTimer=setInterval(()=>{void idleStudy()},30000);
    window.addEventListener('visibilitychange',()=>{if(document.hidden)runner.cancel();else void refresh()});
    window.addEventListener('pagehide',()=>{runner.cancel();clearInterval(timer);clearInterval(studyTimer)});
    void refresh();
  }
}
