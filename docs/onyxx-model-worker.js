// Onyxx guest-voice worker: one pipeline per worker lifetime.
//
// The library loads from the CDN on first use, inside this worker, so the
// page thread never pays for it. The main thread spawns a FRESH worker per
// load attempt and terminates it on unload: a failed or heavy session build
// cannot poison the next try, and terminating frees the session memory.
// On a phone the page and its workers share one memory budget, so the
// attempts stay lean: WASM only, a repository-supported dtype, the graph
// optimizer off and a single thread while the session builds.
let libPromise = null;
let generator = null;
let loadedId = null;

import { selectAvailableDtype } from './onyxx-model-policy.mjs';

const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';

function loadLib() {
  if (!libPromise) libPromise = import(TRANSFORMERS_URL);
  return libPromise;
}

function extractText(out, prompt) {
  if (!Array.isArray(out) || !out.length) return '';
  const g = out[0] && out[0].generated_text;
  if (Array.isArray(g)) {
    const last = g[g.length - 1];
    return last && typeof last.content === 'string' ? last.content : '';
  }
  if (typeof g !== 'string') return '';
  if (typeof prompt === 'string' && prompt && g.indexOf(prompt) === 0) return g.slice(prompt.length);
  return g;
}

self.onmessage = async (e) => {
  const msg = e && e.data;
  if (!msg || typeof msg.type !== 'string') return;

  if (msg.type === 'load') {
    let availableDtypes = [];
    let selectedDtype = null;
    let discoveryError = '';
    try {
      // Guard: Transformers.js 4.3.2 accepts only auto, fp32, fp16, q8,
      // int8, uint8, q4, bnb4, q4f16. A bad dtype used to reach the library
      // and fail as "Invalid dtype: quantized"; reject it here with a plain
      // reason instead of letting the library fail the load.
      const VALID_DTYPES = ['auto', 'fp32', 'fp16', 'q8', 'int8', 'uint8', 'q4', 'bnb4', 'q4f16'];
      if (VALID_DTYPES.indexOf(msg.dtype) === -1) throw new Error('unsupported dtype ' + msg.dtype + '; use one of ' + VALID_DTYPES.join(', '));
      const { pipeline, env, ModelRegistry } = await loadLib();
      env.allowLocalModels = false;
      env.localModelPath = env.localModelPath || '/models/';
      env.remoteHost = env.remoteHost || 'https://huggingface.co/';
      env.remotePathTemplate = env.remotePathTemplate || '{model}/resolve/{revision}/';
      env.useBrowserCache = true;
      if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
        env.backends.onnx.wasm.numThreads = 1;
      }
      try {
        availableDtypes = await ModelRegistry.get_available_dtypes(msg.modelId);
      } catch (err) {
        discoveryError = err && err.message ? err.message : 'dtype discovery failed';
      }
      selectedDtype = availableDtypes.length
        ? selectAvailableDtype(msg.dtype, availableDtypes, msg.device, msg.allowFp32 === true)
        : (discoveryError ? msg.dtype : null);
      if (!selectedDtype) {
        throw new Error('no compatible ONNX quantization for ' + msg.device + '; available dtypes: ' + (availableDtypes.join(', ') || 'none'));
      }
      // Lean session build: no graph optimizer duplication, sequential
      // execution, one thread, no memory arena or pattern while the
      // session builds. A big model still takes a while; it just does not
      // spike the shared phone memory budget the way the defaults do.
      const sessionOptions = {
        graphOptimizationLevel: 'disabled',
        executionMode: 'sequential',
        intraOpNumThreads: 1,
        interOpNumThreads: 1,
        enableCpuMemArena: false,
        enableMemPattern: false,
      };
      generator = await pipeline('text-generation', msg.modelId, {
        dtype: selectedDtype,
        device: msg.device,
        session_options: sessionOptions,
        progress_callback: (p) => {
          self.postMessage({
            type: 'progress',
            status: p && p.status,
            file: p && p.file,
            progress: p && p.progress,
            loaded: p && p.loaded,
            total: p && p.total,
          });
        },
      });
      let chatTemplate = false;
      if (msg.isChat && generator.tokenizer
        && typeof generator.tokenizer.apply_chat_template === 'function') {
        try {
          const rendered = generator.tokenizer.apply_chat_template(
            [{ role: 'user', content: 'hi' }],
            { tokenize: false, add_generation_prompt: true },
          );
          chatTemplate = typeof rendered === 'string' && rendered.length > 0;
        } catch {
          chatTemplate = false;
        }
      }
      loadedId = msg.modelId;
      self.postMessage({ type: 'loaded', modelId: msg.modelId, chatTemplate, dtype: selectedDtype, availableDtypes, discoveryError });
    } catch (err) {
      generator = null;
      loadedId = null;
      self.postMessage({
        type: 'error',
        modelId: msg.modelId,
        dtype: msg.dtype,
        device: msg.device,
        errorName: err && err.name ? err.name : 'Error',
        availableDtypes,
        discoveryError,
        stack: err && err.stack ? String(err.stack).slice(0, 2400) : '',
        message: err && err.message ? err.message : 'model load failed',
      });
    }
    return;
  }

  if (msg.type === 'generate') {
    if (!generator) {
      self.postMessage({ type: 'error', id: msg.id, message: 'no model is loaded in this worker' });
      return;
    }
    try {
      const input = msg.isChat ? msg.messages : msg.prompt;
      const out = await generator(input, {
        max_new_tokens: msg.maxNew || 160,
        do_sample: true,
        temperature: 0.8,
        top_k: 40,
        repetition_penalty: 1.15,
      });
      self.postMessage({ type: 'done', id: msg.id, text: extractText(out, msg.isChat ? null : msg.prompt) });
    } catch (err) {
      self.postMessage({ type: 'error', id: msg.id, message: err && err.message ? err.message : 'generation failed' });
    }
    return;
  }
};
