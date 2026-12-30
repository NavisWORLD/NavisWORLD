"""Actual pinned ONNX parity and same-document Pythia handoff in Chromium.
This is not a physical iPhone memory or Safari measurement."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import uuid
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
  page.goto(url+"/index.html",wait_until="load")
  # Playwright framenavigated also fires on history.replaceState/hash routes.
  # CDP distinguishes those from real document replacement. Independently
  # retain a JS sentinel and time origin, so a reload cannot pass.
  navs=[];crashes=[];documents=[];within=[];loads=[]
  cdp=page.context.new_cdp_session(page)
  cdp.send("Page.enable")
  cdp.on("Page.frameNavigated",lambda e: documents.append(e["frame"]["url"]) if not e["frame"].get("parentId") else None)
  cdp.on("Page.navigatedWithinDocument",lambda e: within.append(e["url"]))
  page.on("load",lambda _:loads.append(True))
  sentinel=uuid.uuid4().hex
  origin=page.evaluate("(key)=>{window.__handoffTestDocument=key;return performance.timeOrigin}",sentinel)
  page.on("framenavigated",lambda f:navs.append(f.url) if f==page.main_frame else None)
  page.on("crash",lambda _:crashes.append(True))
  # The physical-phone default may correctly refuse the widened pin.
  # This desktop Chromium fixture explicitly consents to its larger host
  # budget; prove the default refusal instead of relaxing production limits.
  plan=page.evaluate("""async ()=> {
    const m=await import('./model-preflight.mjs?v=profile2-chunks1');
    const man=await (await fetch('./zeref-brain/manifest.json')).json();
    return m.planModelPreflight({...await m.collectDeviceInputs(),isIOS:true,
      hostConsent:false,kind:'pinned',device:'wasm',modelBytes:man.onnx.bytes,
      cachedBytes:0,contextTokens:448});
  }""")
  if not plan["allowed"]:
   page.locator("#brain-go").click(timeout=30000)
   expect(page.locator("#brain-line")).to_contain_text("could not start at preflight",timeout=15000)
   expect(page.locator("#send")).to_be_disabled()
   assert "above this device budget" in page.locator("#brain-line").text_content()
   page.click("#settings-open")
   expect(page.locator("#device-compute-toggle")).to_have_attribute("aria-pressed","false")
   page.click("#device-compute-toggle")
   expect(page.locator("#device-compute-toggle")).to_have_attribute("aria-pressed","true")
   page.click("#settings-close")
   print("HANDOFF_DEFAULT_REFUSED",json.dumps({"peak":plan["peakMB"],"budget":plan["budgetMB"],"fixtureExplicitHostConsent":True,"physicalDevice":False}),flush=True)
  page.locator("#brain-go").click(timeout=30000)
  try:
   expect(page.locator("#send")).to_be_enabled(timeout=180000)
  except AssertionError:
   print("HANDOFF_PREFLIGHT",page.locator("#brain-line").text_content(),flush=True)
   raise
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
  # Real Pythia tokenizer, not an estimated character count. Reproduce
  # long injection and actual 2048 position overflow with a huge old context.
  long_reply=page.evaluate("()=>window.__zerefLocalModel.generate('Old context: '+ 'lots of previous words '.repeat(1000)+'\\nWhat color is the sky?',{maxNew:8})")
  budget=page.evaluate("()=>window.__zerefLocalModel.lastTokenBudget")
  print("PYTHIA_LONG_CONTEXT",json.dumps({"reply":long_reply,"budget":budget}),flush=True)
  assert isinstance(long_reply,str) and budget["inputTokensBefore"]>2048 and budget["folded"],budget
  # A (non-native) helper returning EOS is a measured language miss, not a
  # device crash or failed token optimization. Prove the bounded fallback
  # actually ran before accepting the recorded empty result.
  decode=budget["teacherDecode"]
  assert decode["emptyFinal"]==(not bool(long_reply.strip())),decode
  assert decode["attempts"]==(2 if decode["emptyFirst"] else 1),decode
  assert decode["retryMode"]==("greedy" if decode["emptyFirst"] else "none"),decode
  assert budget["inputTokens"]+budget["replyTokenCap"]+budget["reservedTokens"]<=budget["contextLimit"]<=512,budget
  # Test the actual Talk route too, not just the helper API.
  page.locator("#settings-close").click()
  page.locator("#msg").fill("What color is the sky?")
  page.locator("#send").click()
  expect(page.locator("#log details").first).to_be_attached(timeout=180000)
  expect(page.locator("#send")).to_be_enabled(timeout=180000)
  log=page.locator("#log").inner_text()
  print("PYTHIA_TALK_VERBATIM",json.dumps(log),flush=True)
  assert "teacher assist hit an error" not in log.lower(),log
  assert page.evaluate("()=>window.__zerefDeviceRuntimeStatus().brain") is True
  assert page.evaluate("()=>window.__zerefDeviceRuntimeStatus().helper") is None
  awaitable=page.evaluate("()=>window.__zerefLocalModel.unloadAsync()")
  assert awaitable is True
  final=page.evaluate("()=>({sentinel:window.__handoffTestDocument,origin:performance.timeOrigin})")
  print("PYTHIA_DOCUMENT_LIFECYCLE",json.dumps({"documentNavigations":documents,"sameDocumentNavigations":within,"playwrightFrameEvents":navs,"loadEvents":len(loads),"crashes":len(crashes),"sameSentinel":final.get("sentinel")==sentinel,"sameTimeOrigin":final["origin"]==origin}),flush=True)
  assert not documents and not loads and not crashes
  assert final.get("sentinel")==sentinel and final["origin"]==origin
  browser.close()
finally:
 server.shutdown()
