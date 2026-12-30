"""Actual pinned ONNX parity and same-document Pythia handoff in Chromium.
This is not a physical iPhone memory or Safari measurement."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parents[1]/"docs"
server=ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{server.server_port}"
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch()
  rows=[]
  for isolate in [False,True]:
   ctx=browser.new_context(**pw.devices["iPhone 15 Pro"])
   page=ctx.new_page()
   page.goto(url+"/zeref-brain/manifest.json")
   result=page.evaluate("""async isolatedWorker=>{
    const {loadBrain,readManifest}=await import('/zeref-brain/brain.mjs');
    const man=await readManifest(),args={condition:Array(62).fill(.1),maxPromptTokens:64,maxNewTokens:16};
    let b=await loadBrain(man,()=>{},{skipDiceTable:true,isolatedWorker});
    const mode=b.runtimeIsolation,output=[];
    for(const prompt of ['Hello Zeref','What is a cat?']){
     const r=await b.talk([],prompt,{...args,adaptiveCommit:true});
     output.push({text:r.text,tokenIds:r.tokenIds,accounting:r.adaptiveState.tokenAccounting,verified:r.adaptiveState.readback_verified});
    }
    await b.release();b=await loadBrain(man,()=>{},{skipDiceTable:true,isolatedWorker});
    const restored=b.adaptiveState;
    const r=await b.talk([],'Why are birds animals?',{...args,adaptiveCommit:false});
    output.push({text:r.text,tokenIds:r.tokenIds,accounting:r.adaptiveState.tokenAccounting,verified:r.adaptiveState.readback_verified});
    await b.release();return {pin:man.provenance.training_steps,mode,restored,output,navs:performance.getEntriesByType('navigation').length};
   }""",isolate)
   rows.append(result);print("NATIVE_WORKER_PARITY",json.dumps(result),flush=True)
   assert result["restored"]["turn"]==2
   assert all(x["verified"] for x in result["output"][:2])
   assert result["navs"]==1
   ctx.close()
  assert rows[0]["mode"]=="page-runtime" and rows[1]["mode"]=="dedicated-worker"
  for x,y in zip(rows[0]["output"],rows[1]["output"]):
   assert x["tokenIds"]==y["tokenIds"] and x["text"]==y["text"]
   assert x["accounting"]["finalFastSha256"]==y["accounting"]["finalFastSha256"]
  # Actual app route and model shelf, not a synthetic allocation.
  page=browser.new_page(**pw.devices["iPhone 15 Pro"])
  page.goto(url+"/index.html",wait_until="domcontentloaded")
  navs=[];crashes=[]
  page.on("framenavigated",lambda f:navs.append(f.url) if f==page.main_frame else None)
  page.on("crash",lambda _:crashes.append(True))
  page.locator("#brain-go").click(timeout=30000)
  expect(page.locator("#send")).to_be_enabled(timeout=180000)
  assert any("session-worker.mjs" in w.url for w in page.workers)
  page.locator("#settings-open").click()
  expect(page.locator("#settings-sheet")).to_be_visible()
  page.locator("#model-shelf-settings > summary").click()
  page.evaluate("window.__zerefLoadGroup('models')")
  card=page.locator(".model-card").filter(has=page.get_by_role("heading",name="Pythia 14M",exact=True))
  expect(card).to_have_count(1,timeout=30000)
  card.locator("button.brain-go").click()
  page.wait_for_function("()=>window.__zerefLocalModel?.id==='Xenova/pythia-14m' || (!window.__zerefLocalModel?.loading && /Not loaded|Could not inspect|No published version/.test(document.getElementById('models-status')?.textContent||''))",timeout=600000)
  state=page.evaluate("""()=>({status:document.getElementById('models-status').textContent,model:window.__zerefLocalModel.id,release:window.__zerefLastModelRelease,device:window.__zerefDeviceRuntimeStatus()})""")
  print("PYTHIA_HANDOFF",json.dumps(state),flush=True)
  assert state["model"]=="Xenova/pythia-14m",state
  assert state["release"]["method"]=="dedicated inference worker terminated",state
  assert not any("session-worker.mjs" in w.url for w in page.workers)
  reply=page.evaluate("()=>window.__zerefLocalModel.generate('A cat is an animal.',{maxNew:8})")
  print("PYTHIA_VERBATIM",json.dumps(reply),flush=True)
  assert isinstance(reply,str) and reply.strip(), "Pythia produced no first-token text"
  awaitable=page.evaluate("()=>window.__zerefLocalModel.unloadAsync()")
  assert awaitable is True
  assert not navs and not crashes
  browser.close()
finally:
 server.shutdown()
