import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "docs"
PORT = 4174
MODELS = [
    {"id": "onnx-community/SmolLM2-135M-Instruct-ONNX-MHA", "description": "small Llama-family chat model"},
]

class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)
    def log_message(self, *_args):
        pass

server = ThreadingHTTPServer(("127.0.0.1", PORT), QuietHandler)
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()
try:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded", timeout=60000)
        results = page.evaluate("""async (models) => {
          const {collectDeviceInputs,planModelPreflight}=await import('./model-preflight.mjs');
          const deviceInputs=await collectDeviceInputs();
          const hubResponse = await fetch('https://huggingface.co/api/models?pipeline_tag=text-generation&library=transformers.js&limit=5');
          if (!hubResponse.ok) throw new Error('Hugging Face discovery endpoint returned HTTP ' + hubResponse.status);
          const hubModels = await hubResponse.json();
          if (!Array.isArray(hubModels)) throw new Error('Hugging Face discovery endpoint returned an invalid model list');
          const results = [];
          for (const item of models) {
            const worker = new Worker('./onyxx-model-worker.js', { type: 'module' });
            try {
              const probe = await new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('model quantization probe timed out after 90 seconds')), 90000);
                worker.onmessage = (event) => {
                  const data = event.data || {};
                  if (data.type === 'probe-result') {
                    clearTimeout(timer);
                    resolve(data);
                  } else if (data.type === 'probe-error') {
                    clearTimeout(timer);
                    reject(new Error(data.message || 'model quantization probe failed'));
                  }
                };
                worker.onerror = (event) => {
                  clearTimeout(timer);
                  reject(new Error('probe worker error: ' + (event.message || 'unknown')));
                };
                worker.postMessage({ type: 'probe', modelId: item.id });
              });
              if (!Array.isArray(probe.dtypes) || !probe.dtypes.length) throw new Error('Hub reported no ONNX quantizations');
              const dtype = ['q4', 'q4f16', 'q8', 'int8', 'uint8', 'fp32'].find((candidate) => probe.dtypes.includes(candidate));
              if (!dtype) throw new Error('No compatible WASM quantization in ' + probe.dtypes.join(', '));
              const preflight=planModelPreflight({...deviceInputs,kind:'helper',device:'wasm',modelBytes:probe.variants[dtype]?.bytes,contextTokens:512});
              if(!preflight.allowed)throw new Error('CI preflight refused: '+preflight.reason);
              let chatTemplate = false;
              const loaded = await new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('model load timed out after 10 minutes')), 600000);
                worker.onmessage = (event) => {
                  const data = event.data || {};
                  if (data.type === 'loaded') {
                    clearTimeout(timer);
                    chatTemplate = data.chatTemplate === true;
                    resolve({ modelId: data.modelId, chatTemplate, dtype: data.dtype });
                  } else if (data.type === 'error') {
                    clearTimeout(timer);
                    reject(new Error(data.message + ' [' + data.dtype + ', ' + data.device + ']\\n' + (data.stack || 'no stack')));
                  }
                };
                worker.onerror = (event) => {
                  clearTimeout(timer);
                  reject(new Error('worker error: ' + (event.message || 'unknown')));
                };
                worker.postMessage({
                  type: 'load',
                  preflight,
                  modelId: item.id,
                  dtype,
                  device: 'wasm',
                  isChat: true
                });
              });
              const generated = await new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('generation timed out after 180 seconds')), 180000);
                worker.onmessage = (event) => {
                  const data = event.data || {};
                  if (data.type === 'done') {
                    clearTimeout(timer);
                    resolve(data.text || '');
                  } else if (data.type === 'error') {
                    clearTimeout(timer);
                    reject(new Error(data.message || 'generation failed'));
                  }
                };
                worker.postMessage({
                  type: 'generate',
                  id: results.length + 901,
                  isChat: chatTemplate,
                  messages: chatTemplate ? [{ role: 'user', content: 'Reply with the exact text MODEL_OK.' }] : null,
                  prompt: chatTemplate ? null : 'User: Reply with the exact text MODEL_OK.\\nAssistant:',
                  maxNew: 24
                });
              });
              if (!generated.trim()) throw new Error('model generated an empty reply');
              if (!loaded.dtype) throw new Error('worker did not report the selected dtype');
              if (!loaded.dtype) throw new Error('worker did not report the attempted dtype');
              results.push({ ...loaded, description: item.description, availableDtypes: probe.dtypes, measuredVariantBytes: probe.variants && probe.variants[dtype] ? probe.variants[dtype].bytes : 0, hubSearchResults: hubModels.length, generatedText: generated.slice(0, 160) });
            } finally {
              worker.terminate();
            }
          }
          return results;
        }""", MODELS)
        if errors:
            raise AssertionError("page errors: " + " | ".join(errors))
        print(json.dumps({"modelSmoke": results, "pageErrors": errors}, sort_keys=True))
        browser.close()
finally:
    server.shutdown()
    server.server_close()
