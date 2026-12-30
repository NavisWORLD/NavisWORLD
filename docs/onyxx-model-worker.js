// Onyxx guest-voice worker: one pipeline per worker lifetime.
//
// The library loads from the CDN on first use, inside this worker, so the
// page thread never pays for it. The main thread spawns a FRESH worker per
// load attempt and terminates it on unload: a failed or heavy session build
// cannot poison the next try, and terminating frees the session memory.
// The worker probes each repository's published ONNX variants before loading.
// HER54 coordinates the selected execution path, but it never fabricates a
// quantized file that the repository does not actually publish.
import {boundHelperInput,decodeTeacherBounded} from './onyxx-helper-context.mjs?v=2';
let libPromise = null;
let generator = null;
let loadedId = null;
let generationQueue = Promise.resolve(); // serialized generation in worker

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

  if (msg.type === 'probe') {
    try {
      const { ModelRegistry } = await loadLib();
      if (!ModelRegistry || typeof ModelRegistry.get_available_dtypes !== 'function') {
        throw new Error('Transformers.js ModelRegistry dtype discovery is unavailable');
      }
      const dtypes = await ModelRegistry.get_available_dtypes(msg.modelId);
      const variants = {};
      for (const dtype of Array.isArray(dtypes) ? dtypes : []) {
        try {
          const files = await ModelRegistry.get_pipeline_files('text-generation', msg.modelId, { dtype });
          const metadata = await Promise.all(files.map((file) => ModelRegistry.get_file_metadata(msg.modelId, file)));
          const sizes = metadata.map(item => item && item.size);
          const complete = sizes.length > 0 && sizes.every(n => Number.isFinite(n) && n > 0);
          const bytes = complete ? sizes.reduce((sum,n)=>sum+n,0) : 0;
          variants[dtype] = { files, bytes, complete, largestFileBytes: complete ? Math.max(...sizes) : null, fileSizes: complete ? files.map((path,i)=>({path,bytes:sizes[i]})) : [] };
        } catch (err) {
          variants[dtype] = { files: [], bytes: 0, error: err && err.message ? err.message : 'metadata unavailable' };
        }
      }
      let architecture=null;
      try{
        if(/^[\w.-]+\/[\w.-]+$/.test(msg.modelId)){
          const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
          try{
            const res=await fetch('https://huggingface.co/'+msg.modelId+'/resolve/main/config.json',{signal:controller.signal});
            if(res.ok&&res.body){const reader=res.body.getReader();let total=0,data='';const decoder=new TextDecoder();for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>65536){await reader.cancel();throw Error('Config too large')}data+=decoder.decode(value,{stream:true})}
             const c=JSON.parse(data+decoder.decode());architecture={num_hidden_layers:c.num_hidden_layers,n_layer:c.n_layer,num_attention_heads:c.num_attention_heads,n_head:c.n_head,num_key_value_heads:c.num_key_value_heads,hidden_size:c.hidden_size,n_embd:c.n_embd,head_dim:c.head_dim};}
          }finally{clearTimeout(timer)}
        }
      }catch{}
      self.postMessage({ type: 'probe-result', modelId: msg.modelId, dtypes: Array.isArray(dtypes) ? dtypes : [], variants,architecture });
    } catch (err) {
      self.postMessage({ type: 'probe-error', modelId: msg.modelId, message: err && err.message ? err.message : 'model capability probe failed' });
    }
    return;
  }

  if (msg.type === 'load') {
    let stage='preflight';
    try {
      // Guard: Transformers.js 4.3.2 accepts only auto, fp32, fp16, q8,
      // int8, uint8, q4, bnb4, q4f16. A bad dtype used to reach the library
      // and fail as "Invalid dtype: quantized"; reject it here with a plain
      // reason instead of letting the library fail the load.
      const VALID_DTYPES = ['auto', 'fp32', 'fp16', 'q8', 'int8', 'uint8', 'q4', 'q2', 'q1', 'bnb4', 'q4f16', 'q2f16', 'q1f16'];
      if (VALID_DTYPES.indexOf(msg.dtype) === -1) throw new Error('unsupported dtype ' + msg.dtype + '; use one of ' + VALID_DTYPES.join(', '));
      if (!msg.preflight || msg.preflight.schema !== 'zeref-model-preflight/v1' || msg.preflight.allowed !== true || !Number.isFinite(msg.preflight.modelBytes) || !Number.isFinite(msg.preflight.peakMB) || !Number.isFinite(msg.preflight.budgetMB) || msg.preflight.peakMB > msg.preflight.budgetMB) throw new Error('Model preflight refused');
      stage='runtime import';
      const { pipeline, env } = await loadLib();
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
        env.backends.onnx.wasm.numThreads = 1; // GitHub Pages has no cross-origin isolation, so no SharedArrayBuffer threads; WebGPU is the fast path when present
      }
      const selectedDtype = msg.dtype;
      // Lean session build: no graph optimizer duplication, sequential
      // execution, one thread, no memory arena or pattern while the
      // session builds. A big model still takes a while; it just does not
      // spike the shared phone memory budget the way the defaults do.
      // Bounded resident session in every mode: sequential execution, one
      // thread, no memory arena or pattern. Streaming and slow modes use
      // the smallest published quantization (chosen by the page governor)
      // and chunked download with progress; the session itself still holds
      // that chosen quantization while it runs, which the card states.
      const sessionOptions = {
        graphOptimizationLevel: 'disabled',
        executionMode: 'sequential',
        intraOpNumThreads: 1,
        interOpNumThreads: 1,
        enableCpuMemArena: false,
        enableMemPattern: false,
      };
      stage='download/cache or runtime allocation';
      self.postMessage({ type: 'progress', stage, status: 'starting', file: 'smallest published version, ' + (msg.mode || 'resident') + ' mode', progress: 0 });
      generator = await pipeline('text-generation', msg.modelId, {
        dtype: selectedDtype,
        device: msg.device,
        session_options: sessionOptions,
        progress_callback: (p) => {
          if(p?.status==='ready')stage='runtime ready';
          else if(p?.file&&/tokenizer|vocab|merges/i.test(p.file))stage='tokenizer';
          else if(p?.status==='done')stage='parse / '+(msg.device==='webgpu'?'GPU allocation':'WASM allocation');
          else if(p?.file)stage='download/cache';
          self.postMessage({stage,
            type: 'progress',
            status: p && p.status,
            file: p && p.file,
            progress: p && p.progress,
            loaded: p && p.loaded,
            total: p && p.total,
          });
        },
      });
      stage='tokenizer / template configuration';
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
      self.postMessage({ type: 'loaded', modelId: msg.modelId, chatTemplate, dtype: selectedDtype,stage:'loaded; first token not run' });
    } catch (err) {
      generator = null;
      loadedId = null;
      // Plain receipt first, raw reason kept: a memory or device
      // failure must read as a next step, not a stack dump.
      const raw = err && err.message ? err.message : 'model load failed';
      const plain = /memory|allocation|out of|oom/i.test(raw)
        ? 'ran out of memory building this variant; a smaller helper is the downshift. Raw: ' + raw
        : /webgpu|gpu|adapter|device/i.test(raw) && msg.device === 'webgpu'
          ? 'WebGPU path failed on this device; the WASM downshift is next when admitted. Raw: ' + raw
          : raw;
      self.postMessage({
        type: 'error',
        modelId: msg.modelId,
        dtype: msg.dtype,
        device: msg.device,
        stage,
        errorName: err && err.name ? err.name : 'Error',
        stack: err && err.stack ? String(err.stack).slice(0, 2400) : '',
        message: plain,
      });
    }
    return;
  }

  if (msg.type === 'generate') {
    // Queue behind any reply already running; never two at once.
    generationQueue = generationQueue.then(() => handleGenerate(msg), () => handleGenerate(msg));
    return;
  }
};

async function handleGenerate(msg) {
    if (!generator) {
      self.postMessage({ type: 'error', id: msg.id, message: 'no model is loaded in this worker' });
      return;
    }
    try {
      const bound=boundHelperInput({tokenizer:generator.tokenizer,config:generator.model?.config||{},input:msg.isChat?msg.messages:msg.prompt,isChat:msg.isChat===true,maxNew:msg.maxNew,requested:msg.contextLimit});
      const input=bound.input;
      await new Promise((r) => setTimeout(r, 0)); // chunk yield before generation
      const greedy = msg.greedy === true;
      const decoded=await decodeTeacherBounded(forceGreedy=>generator(input,{
        max_new_tokens: bound.maxNew, do_sample: !forceGreedy,
        temperature:forceGreedy?undefined:(Number.isFinite(msg.temperature)?msg.temperature:0.7),
        top_p:forceGreedy?undefined:(Number.isFinite(msg.topP)?msg.topP:0.9),
        repetition_penalty:1.12,
      }),out=>extractText(out,msg.isChat?null:input),greedy);
      const text=decoded.text,tokenBudget={...bound.receipt,teacherDecode:decoded.teacherDecode};
      await new Promise((r) => setTimeout(r, 0)); // yield so KV/output buffers can release
      self.postMessage({ type: 'done', id: msg.id, text,tokenBudget,stage:text.trim()?'first token / generation passed':'empty generation' });
    } catch (err) {
      self.postMessage({ type: 'error', id: msg.id, stage:'first token / generation',message: err && err.message ? err.message : 'generation failed' });
    }
}
