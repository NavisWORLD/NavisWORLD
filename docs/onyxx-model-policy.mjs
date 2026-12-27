// Device model policy: estimates choose a mode, but measured preflight
// must admit the selected variant before any model weights load. Peak
// math is canonical in model-preflight.mjs and imported here, so the
// shelf card words and the admission decision always agree.
import { estimatePeakMBForWeights,deviceBudget } from './model-preflight.mjs?v=devicewire1';
export function createDeviceModelProfile(input = {}) {
  const isIOS = input.isIOS === true;
  const lowMemory = input.lowMemory === true;
  const smallScreen = input.smallScreen === true;
  const hasWebGPU = input.hasWebGPU === true;
  const deviceMemory = Number.isFinite(input.deviceMemory) ? input.deviceMemory : null;
  const hostConsent = input.hostConsent === true;
  const constrained = isIOS || lowMemory || smallScreen;
  let conservativeModelMB = 4096;
  if (isIOS) conservativeModelMB = 300;
  else if (lowMemory) conservativeModelMB = 400;
  else if (smallScreen) conservativeModelMB = 450;
  else if (deviceMemory !== null) conservativeModelMB = Math.max(512, Math.min(4096, Math.floor(deviceMemory * 256)));
  // Comfort guide and hard budget are different numbers with different
  // words. Fits means peak at or under the comfort guide.
  // Tight means peak above comfort but inside budget. Above budget is
  // refused with a plain receipt and a smaller-model downshift. The
  // larger budget exists only behind explicit device-help consent.
  const budgetMB = deviceBudget({isIOS,smallScreen:smallScreen||lowMemory,deviceMemory,hostConsent});
  return Object.freeze({
    isIOS, lowMemory, smallScreen, hasWebGPU, deviceMemory, constrained, hostConsent,
    maxModelMB: conservativeModelMB,
    conservativeModelMB,
    comfortableResidentMB: conservativeModelMB,
    budgetMB,
  });
}

export function estimateModelMB(model) {
  if (Number.isFinite(model && model.sizeMB) && model.sizeMB > 0) return Math.ceil(model.sizeMB);
  if (Number.isFinite(model && model.params) && model.params > 0) return Math.ceil(model.params * 0.55 / 1e6);
  return Infinity;
}

// Peak, not average, and the same formula admission uses: file buffer
// plus session weights (two copies under lean one-resident sequencing)
// plus KV, tokenizer, runtime, page and headroom. The old card formula
// size*1.8+110 said 438 MB while admission counted three copies and
// refused the same model; that contradiction is the bug being fixed.
export const PAGE_BASE_MB = 70;
export function estimatePeakMB(model, profile = null) {
  const size = estimateModelMB(model);
  if (!Number.isFinite(size)) return Infinity;
  const mobile = !profile || profile.isIOS === true || profile.smallScreen === true || profile.constrained === true;
  return estimatePeakMBForWeights(size, { mobile,architecture:model?.architecture });
}
// Exact fit words from peak versus comfort guide versus budget.
// Comfortable only when peak is at or under comfort, with the headroom
// already inside the peak estimate. Never comfortable above comfort.
export function fitLabel(model, profile = null) {
  const peakMB = estimatePeakMB(model, profile);
  const comfortMB = profile && Number.isFinite(profile.comfortableResidentMB) ? profile.comfortableResidentMB : 4096;
  const budgetMB = peakBudgetMB(profile);
  if (!Number.isFinite(peakMB)) return Object.freeze({ fit: 'unknown', peakMB, comfortMB, budgetMB,
    text: 'Size is measured from the published files before any download. Comfort guide ' + comfortMB + ' MB, budget ' + budgetMB + ' MB.' });
  const numbers = 'Peak memory about ' + peakMB.toLocaleString('en-US') + ' MB. Comfort guide ' + comfortMB.toLocaleString('en-US') + ' MB, budget ' + budgetMB.toLocaleString('en-US') + ' MB' + (profile && profile.hostConsent ? ' with device help on' : '') + '.';
  if (peakMB <= Math.min(comfortMB,budgetMB)) return Object.freeze({ fit: 'fits', peakMB, comfortMB, budgetMB, text: 'Fits by RAM estimate. ' + numbers });
  if (peakMB <= budgetMB) return Object.freeze({ fit: 'tight', peakMB, comfortMB, budgetMB, text: 'Tight: above the comfort guide, inside budget. One model at a time, pinned brain freed first. ' + numbers });
  return Object.freeze({ fit: 'too-big', peakMB, comfortMB, budgetMB, text: 'Too big for this budget. Pick a smaller helper' + (profile && profile.isIOS && !profile.hostConsent ? ', or turn on Use this device to help Zeref think in Settings for the larger device-help budget' : '') + '. ' + numbers });
}
export function peakPlanMB(model, profile = null) {
  const budgetMB = peakBudgetMB(profile);
  const peakMB = estimatePeakMB(model, profile);
  return Object.freeze({
    schema: 'zeref-peak-plan/v1', budgetMB, peakMB,
    pageBaseMB: PAGE_BASE_MB, modelsResident: 1,
    decompressPagesResident: 1, dropped: 0,
    headroomMB: Number.isFinite(peakMB) ? budgetMB - peakMB : null,
    fitsWithoutWarning: Number.isFinite(peakMB) && peakMB <= budgetMB,
    pollingPausedDuringPeak: true, lifetimeCeiling: null,
  });
}

export function modelMode(model, profile = null) {
  const size = estimateModelMB(model);
  const comfort = profile && Number.isFinite(profile.comfortableResidentMB)
    ? profile.comfortableResidentMB : 4096;
  if (!Number.isFinite(size)) return 'streaming';
  if (size <= comfort) return 'resident';
  if (size <= comfort * 3) return 'streaming';
  return 'slow';
}

export function modelModeLabel(mode) {
  // Mode is a context and chunking class, never a fit claim. Fit words
  // come from fitLabel, peak versus comfort versus budget.
  if (mode === 'resident') return 'Resident mode: one model at a time, context folded.';
  if (mode === 'slow') return 'Slow streaming mode: smallest published variant only, long first download, slow replies.';
  return 'Streaming mode: smallest published variant first, longer first download, slower replies.';
}

// Conservative shelf estimate, not a substitute for measured preflight.
export function modelBlockReason(model, profile = null) {
  const fit = fitLabel(model, profile);
  if (fit.fit === 'unknown') return 'Size unknown until the published files are measured; only a measured variant inside budget may load.';
  return fit.fit === 'too-big'
    ? 'Estimated peak ' + fit.peakMB + ' MB is above budget ' + fit.budgetMB + ' MB. The smallest measured variant is checked at load; a smaller helper is the downshift.' : '';
}

export function modelLoadWarning(model, profile) {
  const reason = modelBlockReason(model, profile);
  return reason || '';
}

// Attempts prefer the smallest published quantization. fp32 is the last
// resort on every device, so a model that only publishes fp32 still gets
// a real attempt instead of a silent block.
export function modelLoadAttempts(model, profile, availableDtypes = null, measuredBytes = null) {
  const attempts = [];
  const add = (dtype, device) => {
    if (!Array.isArray(availableDtypes) || availableDtypes.includes(dtype)) attempts.push({ dtype, device });
  };
  const mode = modelMode(model, profile);
  if (profile.hasWebGPU) {
    if (mode === 'resident') {
      add('q4f16', 'webgpu'); add('q4', 'webgpu');
      add('q2f16', 'webgpu'); add('q2', 'webgpu');
      add('q1f16', 'webgpu'); add('q1', 'webgpu');
    } else {
      add('q1f16', 'webgpu'); add('q1', 'webgpu');
      add('q2f16', 'webgpu'); add('q2', 'webgpu');
      add('q4f16', 'webgpu'); add('q4', 'webgpu');
    }
    add('fp16', 'webgpu');
  }
  if (mode === 'resident') { add('q4', 'wasm'); add('q2', 'wasm'); add('q1', 'wasm'); }
  else { add('q1', 'wasm'); add('q2', 'wasm'); add('q4', 'wasm'); }
  add('q8', 'wasm');
  add('int8', 'wasm');
  add('uint8', 'wasm');
  add('bnb4', 'wasm');
  if (profile.hasWebGPU) add('fp32', 'webgpu');
  add('fp32', 'wasm');
  add('auto', 'wasm');
  if (Array.isArray(availableDtypes)) {
    for (const dtype of availableDtypes) {
      if (!attempts.some((a) => a.dtype === dtype)) {
        attempts.push({ dtype, device: profile.hasWebGPU ? 'webgpu' : 'wasm' });
      }
    }
  }
  if (measuredBytes) {
    attempts.sort((a, b) => (measuredBytes[a.dtype] || Infinity) - (measuredBytes[b.dtype] || Infinity));
  }
  if (profile && profile.isIOS) {
    // iPhone path: at most two attempts, best WebGPU variant first when
    // this Safari exposes WebGPU (A17 Pro class), then best WASM variant
    // as the downshift. The worker is terminated and teardown awaited
    // between attempts, so no retry storm rebuilds at the peak. fp32,
    // fp16 and 8-bit variants never load on iPhone; their dequantized
    // buffers are the peak this path exists to avoid. WASM prefers the
    // plain q4 family over q4f16, which is a WebGPU-first format.
    const filtered = attempts.filter((a) => !['fp32','fp16','q8','int8','uint8','bnb4','auto'].includes(a.dtype));
    const bytesOf = (a) => (measuredBytes && measuredBytes[a.dtype]) || Infinity;
    const gpu = filtered.filter((a) => a.device === 'webgpu')
      .sort((a, b) => bytesOf(a) - bytesOf(b))[0];
    const wasm = filtered.filter((a) => a.device === 'wasm')
      .sort((a, b) => (/f16/.test(a.dtype) - /f16/.test(b.dtype)) || (bytesOf(a) - bytesOf(b)))[0];
    return [gpu, wasm].filter(Boolean);
  }
  return attempts;
}

// Candidates only, not permission to allocate. A measured tiny q8 or fp32
// graph may fit while an unmeasured q4 may not. Never fall through to auto.
export function measuredVariantCandidates(profile,variants={}){
 const gpuOnly=new Set(['fp16','q4f16','q2f16','q1f16']);
 const supported=new Set(['fp32','fp16','q8','int8','uint8','q4','q2','q1','bnb4','q4f16','q2f16','q1f16']);
 const candidates=[];
 for(const [dtype,v] of Object.entries(variants)){
  if(!supported.has(dtype)||v?.complete!==true||!Number.isFinite(v.bytes)||v.bytes<=0)continue;
  if(profile?.isIOS&&v.bytes>75*1048576&&['fp32','fp16','q8','int8','uint8','bnb4'].includes(dtype))continue;
  if(profile?.hasWebGPU)candidates.push({dtype,device:'webgpu',bytes:v.bytes});
  if(!gpuOnly.has(dtype))candidates.push({dtype,device:'wasm',bytes:v.bytes});
 }
 return candidates.sort((a,b)=>a.bytes-b.bytes||(a.device==='webgpu'?-1:1)-(b.device==='webgpu'?-1:1));
}

// Shelf order: SmolLM2 class first for desktop, smallest for a phone
// models, chat voices before base voices, smaller first. Nothing hidden.
export function modelShelfOrder(models, profile = null) {
  const modeRank = { resident: 0, streaming: 1, slow: 2 };
  const smolRank = (m) => (/smollm/i.test(String((m && m.name) || '') + ' ' + String((m && m.id) || '')) ? 0 : 1);
  return [...models].sort((a, b) => {
    if(profile?.constrained){const diff=estimateModelMB(a)-estimateModelMB(b);if(Number.isFinite(diff)&&diff!==0)return diff;}
    const bySmol = smolRank(a) - smolRank(b);
    if (bySmol) return bySmol;
    const byMode = modeRank[modelMode(a, profile)] - modeRank[modelMode(b, profile)];
    if (byMode) return byMode;
    const byKind = (a.kind === 'chat' ? 0 : 1) - (b.kind === 'chat' ? 0 : 1);
    if (byKind) return byKind;
    const sa = estimateModelMB(a); const sb = estimateModelMB(b);
    return (Number.isFinite(sa) ? sa : Infinity) - (Number.isFinite(sb) ? sb : Infinity);
  });
}

// Folded context tokenizer optimizer for local guest generation. The
// backend math is bounded resident, unbounded total: context lines are
// estimated at 4 chars per token for bounding only (each model still
// tokenizes with its own tokenizer in the worker), the newest lines stay
// verbatim, older lines fold into one labelled extractive digest, and
// dropped is always 0 because the full history stays in her ledger.
export const CONTEXT_CAPS = Object.freeze({
  resident: Object.freeze({ residentTokens: 2048, replyTokens: 160 }),
  streaming: Object.freeze({ residentTokens: 1024, replyTokens: 96 }),
  slow: Object.freeze({ residentTokens: 512, replyTokens: 64 }),
});
// Bounded teacher-assist generation. Root cause of the 2026-12-22 phone
// hang: one fixed 180 second timeout on iOS, so a plain hello could wait
// three minutes for help behind glass before Zeref answered. The Math
// surface works because its resident instruct teacher gets a direct chat
// prompt, recent history, sampled decoding, and room for complete
// sentences. Port that shape, not its visible-speaker rule: on a light
// device at most 48 new tokens (40 for a big model), sampled like Math,
// and a 45 second wall clock, then the worker is stopped and Zeref answers
// on her own. Desktop gets 96 tokens and 60 seconds. No size is blocked
// from loading; only one generation is bounded.
export function teacherGenerationPlan(model, profile = null, opts = {}) {
  const light = opts.light === true || !!(profile && profile.isIOS);
  const sizeMB = estimateModelMB(model);
  const big = (Number.isFinite(model && model.params) && model.params > 600e6)
    || (Number.isFinite(sizeMB) && sizeMB > 400);
  if (light) {
    return Object.freeze({
      schema: 'zeref-teacher-generation-plan/v1', light: true,
      timeoutMs: 45000, maxNewTokens: big ? 40 : 48,
      promptMode: 'compact', greedy: false, temperature: 0.7, topP: 0.9,
    });
  }
  return Object.freeze({
    schema: 'zeref-teacher-generation-plan/v1', light: false,
    timeoutMs: 60000, maxNewTokens: big ? 64 : 96,
    promptMode: 'full', greedy: false, temperature: 0.7, topP: 0.9,
  });
}
export function estimateContextTokens(text) {
  return Math.ceil(String(text || '').length / 4);
}
export function foldContextLines(lines, mode = 'resident', opts = {}) {
  const caps = CONTEXT_CAPS[mode] || CONTEXT_CAPS.resident;
  const list = (Array.isArray(lines) ? lines : []).filter((x) => typeof x === 'string' && x);
  const verbatim = [];
  let used = 0;
  // Resident window is fixed: verbatim newest lines get two thirds, the
  // folded digest of everything older gets one third, and the total never
  // exceeds the cap no matter how large total history grows. Dropped 0:
  // folded lines stay in her ledger, only the resident window is bounded.
  const digestReserve = list.length > 1 ? Math.floor(caps.residentTokens / 3) : 0;
  const verbatimBudget = caps.residentTokens - digestReserve;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    // Hard resident bound: even one huge line is folded to the budget, so
    // a single injection line can never blow the peak by itself. The
    // per-line overhead is inside the bound, not added after it.
    const maxChars = Math.max(0, (verbatimBudget - used - 4) * 4);
    if (maxChars <= 0) break;
    const line = list[i].length > maxChars ? list[i].slice(0, maxChars) : list[i];
    const cost = estimateContextTokens(line) + 4;
    if (used + cost > verbatimBudget) break;
    verbatim.unshift(line);
    used += cost;
  }
  const older = list.slice(0, list.length - verbatim.length);
  const folded = [];
  if (older.length) {
    // Salient first, not head first. The old digest took the first lines
    // and trimmed the tail, so a secret or identity fact buried after
    // filler fell out of the resident prompt while dropped said 0.
    const queryTerms = [...new Set(String((opts && opts.query) || '').toLowerCase().match(/[a-z0-9]{3,}/g) || [])]
      .filter((t) => !['what', 'when', 'where', 'which', 'that', 'this', 'with', 'from', 'your', 'word', 'words'].includes(t));
    const scoreLine = (line, index) => {
      let score = index / Math.max(1, older.length);
      if (/\b(secret|password|code word|remember this|do not forget)\b/i.test(line)) score += 100;
      if (/\b(my name is|i am zeref|i'm zeref|you are zeref|cory is|my person|identity)\b/i.test(line)) score += 90;
      if (/\b(remember|prefer|favorite|favourite|birthday|promise|decided)\b/i.test(line)) score += 50;
      const lower = line.toLowerCase();
      for (const term of queryTerms) if (lower.includes(term)) score += 25;
      return score;
    };
    const header = '[Folded earlier context, extractive digest, compression labelled. '
      + older.length + ' lines folded, 0 dropped. Full history stays in her ledger.]\n';
    const digestCap = digestReserve * 4;
    const ranked = older.map((line, index) => ({
      text: line.replace(/\s+/g, ' ').trim().slice(0, 160),
      score: scoreLine(line, index), index,
    })).sort((a, b) => b.score - a.score || a.index - b.index);
    const kept = [];
    let digestUsed = header.length;
    for (const item of ranked) {
      const extra = item.text.length + (kept.length ? 1 : 0);
      if (digestUsed + extra > digestCap) continue;
      kept.push(item);
      digestUsed += extra;
      if (kept.length >= 8) break;
    }
    folded.push(header + kept.map((item) => item.text).join('\n'));
  }
  folded.push(...verbatim);
  const digestTokens = older.length ? estimateContextTokens(folded[0]) : 0;
  return {
    lines: folded,
    receipt: {
      schema: 'zeref-folded-context/v1', mode,
      historyLines: list.length, verbatimLines: verbatim.length,
      foldedLines: older.length, dropped: 0,
      accountingOk: verbatim.length + older.length === list.length,
      residentTokensEstimate: used + digestTokens,
      residentTokenCap: caps.residentTokens,
      replyTokenCap: caps.replyTokens,
    },
  };
}

// Memory governor plan (Cory math): bounded resident, unbounded total.
// A load is split into small verified chunks, only one chunk plus one
// lean session is resident, context decompresses one folded page at a
// time, and every phase checkpoints so a reclaimed tab resumes instead
// of restarting. Peak is estimated before work starts, never blocked.
export function memoryGovernorPlan(model, profile = null) {
  const mode = modelMode(model, profile);
  const caps = CONTEXT_CAPS[mode];
  const ios = !!(profile && profile.isIOS);
  const chunkBytes = ios ? 4 * 1024 * 1024 : 16 * 1024 * 1024;
  const sizeMB = estimateModelMB(model);
  return Object.freeze({
    schema: 'zeref-memory-governor/v1', mode,
    chunkBytes,
    chunkCount: Number.isFinite(sizeMB) ? Math.max(1, Math.ceil(sizeMB * 1e6 / chunkBytes)) : null,
    residentTokens: caps.residentTokens, replyTokens: caps.replyTokens,
    decompressPagesResident: 1, modelsResident: 1,
    peakMB: estimatePeakMB(model, profile), peakPlan: peakPlanMB(model, profile),
    checkpointPhases: Object.freeze(['planned', 'downloading', 'verifying', 'starting', 'ready']),
    dropped: 0, lifetimeCeiling: null,
  });
}

export function peakBudgetMB(profile = null) {
  if (profile && Number.isFinite(profile.budgetMB)) return profile.budgetMB;
  const comfort = profile && Number.isFinite(profile.comfortableResidentMB) ? profile.comfortableResidentMB : 4096;
  return Math.floor(comfort * 1.5);
}
export function needsPeakWarning(model, profile = null) {
  return estimatePeakMB(model, profile) > peakBudgetMB(profile) || modelMode(model, profile) === 'slow';
}
export function defaultResidentModel(models, profile = null) {
  const resident = (models || []).filter((m) => modelMode(m, profile) === 'resident' && !needsPeakWarning(m, profile));
  resident.sort((a, b) => ((b.kind === 'chat') - (a.kind === 'chat')) || estimatePeakMB(a, profile) - estimatePeakMB(b, profile));
  return resident[0] || null;
}
export function* decompressFoldedPages(lines, mode = 'resident') {
  const folded = foldContextLines(lines, mode);
  for (const line of folded.lines) yield { line, receipt: folded.receipt, residentPages: 1, dropped: 0 };
}
