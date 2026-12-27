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
        # iPhone-shaped page: small viewport and iPhone user agent. Chromium
        # is not Safari, so this proves the load path and iPhone budget
        # math end to end; the physical iPhone verdict stays Cory's.
        page = browser.new_page(viewport={"width": 393, "height": 852}, user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1", is_mobile=True, has_touch=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded", timeout=60000)
        results = page.evaluate("""async (models) => {
          const {collectDeviceInputs,planModelPreflight}=await import('./model-preflight.mjs');
          const {createDeviceModelProfile,modelLoadAttempts,fitLabel}=await import('./onyxx-model-policy.mjs');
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
              // Smallest chat helper on the iPhone path: WASM downshift
              // variant chosen by policy from measured bytes, admitted
              // under the device-help consent budget, refused without it
              // when the variant peak is above the default budget.
              const measuredBytes=Object.fromEntries(Object.entries(probe.variants).map(([d,v])=>[d,v.bytes]));
              const iphoneProfile=createDeviceModelProfile({isIOS:true,hasWebGPU:false,hostConsent:true});
              const attempts=modelLoadAttempts({sizeMB:115},iphoneProfile,probe.dtypes,measuredBytes);
              if(!attempts.length)throw new Error('No iPhone attempt from '+probe.dtypes.join(', '));
              const dtype=attempts[0].dtype;
              const variantBytes=probe.variants[dtype]?.bytes;
              const noConsent=planModelPreflight({isIOS:true,kind:'helper',device:'wasm',modelBytes:variantBytes,quota:8192*1048576,usage:0,contextTokens:512});
              const preflight=planModelPreflight({isIOS:true,kind:'helper',device:'wasm',modelBytes:variantBytes,quota:8192*1048576,usage:0,contextTokens:512,hostConsent:true,comfortMB:300});
              if(!preflight.allowed)throw new Error('CI iPhone consent preflight refused: '+preflight.reason);
              if(preflight.status==='fits comfortably'&&preflight.peakMB>300)throw new Error('false comfort claim at peak '+preflight.peakMB);
              const fit=fitLabel({sizeMB:Math.ceil(variantBytes/1048576)},iphoneProfile);
              if(fit.fit==='comfortable'&&fit.peakMB>300)throw new Error('card fit wording false comfort');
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
              results.push({ ...loaded, description: item.description, availableDtypes: probe.dtypes, measuredVariantBytes: variantBytes || 0, iphonePeakMB: preflight.peakMB, iphoneBudgetMB: preflight.budgetMB, iphoneStatus: preflight.status, noConsentAllowed: noConsent.allowed, hubSearchResults: hubModels.length, generatedText: generated.slice(0, 160) });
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
