import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "docs"
PORT = 4174
MODELS = [
    ("onnx-community/SmolLM2-135M-Instruct-ONNX-MHA", "small Llama-family chat model"),
    ("onnx-community/Qwen3-0.6B-Instruct-ONNX", "Qwen3 architecture chat model"),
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
          const results = [];
          for (const item of models) {
            const worker = new Worker('./onyxx-model-worker.js', { type: 'module' });
            try {
              let chatTemplate = false;
              const loaded = await new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('model load timed out after 10 minutes')), 600000);
                worker.onmessage = (event) => {
                  const data = event.data || {};
                  if (data.type === 'loaded') {
                    clearTimeout(timer);
                    chatTemplate = data.chatTemplate === true;
                    resolve({ modelId: data.modelId, chatTemplate, dtype: data.dtype, availableDtypes: data.availableDtypes || [], discoveryError: data.discoveryError || '' });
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
                  modelId: item.id,
                  dtype: 'q4',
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
              if (loaded.availableDtypes.length && !loaded.availableDtypes.includes(loaded.dtype)) throw new Error('worker selected a dtype not shipped by the repository');
              if (!loaded.availableDtypes.length && !loaded.discoveryError) throw new Error('worker neither discovered model dtypes nor reported why discovery was unavailable');
              results.push({ ...loaded, description: item.description, generatedText: generated.slice(0, 160) });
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
