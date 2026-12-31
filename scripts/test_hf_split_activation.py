"""Actual explicit HF Wake/Talk, independent guest, owner fast reload, native rollback.

Hosted Chromium iPhone-sized viewport only. No physical iPhone RAM claim.
"""
import json
from functools import partial
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]/'docs'
if not Path('build/hf-split-activation-ready').exists():
    print('Alternate release absent for this pin; optional live fixture not attempted.')
    raise SystemExit(0)
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}'
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch()
  owner=browser.new_context(**pw.devices['iPhone 15 Pro'])
  page=owner.new_page();page.goto(url+'/zeref-brain/manifest.json')
  r=page.evaluate("""async()=>{
    const {loadBrain,readManifest}=await import('/zeref-brain/brain.mjs');
    const {readHFSplitManifest}=await import('/zeref-brain/hf-split-manifest.mjs');
    const man=await readManifest(),split=await readHFSplitManifest(man);
    if(!split)throw Error('verified split missing');
    const args={condition:Array(62).fill(.1),maxPromptTokens:64,maxNewTokens:16};
    let b=await loadBrain(man,()=>{},{skipDiceTable:true,isolatedWorker:true,hfSplit:split});
    const before=b.adaptiveState,route=b.route;
    const x=await b.talk([],'Hello Zeref',{...args,adaptiveCommit:true});
    const committed=x.adaptiveState;
    await b.release();
    b=await loadBrain(man,()=>{},{skipDiceTable:true,isolatedWorker:true,hfSplit:split});
    const restored=b.adaptiveState;const warm={from:b.from,cached:b.cached,stats:b.cacheStats,bytes:b.modelBytes};
    const y=await b.talk([],'What is a tree?',{...args,adaptiveCommit:false});
    await b.release();
    return {route,before,committed,restored,warm,scratch:y.adaptiveState,receipt:x.servingReceipt,text:x.text,navs:performance.getEntriesByType('navigation').length};
  }""")
  print('HF_ROUTE_OWNER',json.dumps(r),flush=True)
  assert r['route']=='hf-split' and r['before']['turn']==0
  assert r['committed']['readback_verified'] and r['committed']['tokenAccounting']['durableMatrixWrites']==1
  assert r['committed']['tokenAccounting']['evaluatedSelectedTokens']==r['committed']['tokenAccounting']['selectedTokens']
  assert r['warm']['from']=='cache' and r['warm']['cached'] is True and r['warm']['stats']['networkBytes']==0 and r['warm']['stats']['reusedBytes']==r['warm']['bytes'],r['warm']
  assert r['restored']['turn']==1 and r['restored']['sha256']==r['committed']['sha256'] and r['scratch']['tokenAccounting']['durableMatrixWrites']==0
  assert r['receipt']['hfSplit']['checkpointSha256']==r['committed']['tokenAccounting']['checkpointSha256']
  assert r['receipt']['loop46']['executedPassesMeasured'] and r['navs']==1
  owner.close()
  guest=browser.new_context(**pw.devices['iPhone 15 Pro']);page=guest.new_page()
  page.goto(url+'/index.html',wait_until='load')
  origin=page.evaluate('performance.timeOrigin')
  expect(page.locator('#brain-hf-go')).to_be_visible(timeout=30000)
  plan=page.evaluate("""async()=>{
    const m=await import('./model-preflight.mjs?v=profile2-chunks1-pages1-range2');
    const man=await(await fetch('./zeref-brain/hf-split/manifest.json')).json();
    return m.planModelPreflight({...await m.collectDeviceInputs(),isIOS:true,hostConsent:false,kind:'pinned',device:'wasm',modelBytes:man.aggregate.bytes,cachedBytes:0,contextTokens:448});
  }""")
  if not plan['allowed']:
    page.locator('#brain-hf-go').click()
    expect(page.locator('#brain-line')).to_contain_text('above this device budget',timeout=20000)
    expect(page.locator('#brain-line')).to_contain_text('too big / unavailable')
    assert page.evaluate("()=>window.__zerefDeviceRuntimeStatus().route")!='hf-split'
    page.click('#settings-open');page.click('#device-compute-toggle');page.click('#settings-close')
  page.locator('#brain-hf-go').click()
  expect(page.locator('#send')).to_be_enabled(timeout=180000)
  expect(page.locator('#brain-line')).to_contain_text('HF causal loop loaded')
  assert page.evaluate("()=>window.__zerefDeviceRuntimeStatus().route")=='hf-split'
  assert 'new local state' in page.locator('#brain-line').text_content()
  page.locator('#msg').fill('Hello Zeref')
  page.locator('#send').click()
  expect(page.locator('#log details').first).to_be_attached(timeout=180000)
  expect(page.locator('#send')).to_be_enabled(timeout=180000)
  receipt=page.locator('#log details').last.text_content()
  assert 'HF causal loop · DERIVED' in receipt,receipt
  assert page.evaluate('performance.timeOrigin')==origin
  print('HF_ROUTE_GUEST_TALK',json.dumps({'isolatedGuest':True,'visibleReceipt':True,'sameDocument':True}),flush=True)
  expect(page.locator('#brain-go')).to_have_text('Switch native')
  page.locator('#brain-go').click()
  # Send is still enabled during the asynchronous preflight of the resident HF model.
  # Wait for the real native session, not the former session's enabled composer.
  page.wait_for_function("()=>{const s=window.__zerefDeviceRuntimeStatus();return s.route==='native'&&!s.brainLoading;}",timeout=180000)
  expect(page.locator('#brain-line')).to_contain_text('Pinned mouth loaded in this browser')
  expect(page.locator('#send')).to_be_enabled(timeout=180000)
  assert page.evaluate("()=>window.__zerefDeviceRuntimeStatus().route")=='native'
  assert page.evaluate("()=>window.__zerefLastModelRelease?.method")=='dedicated inference worker terminated'
  assert page.evaluate('performance.timeOrigin')==origin
  print('HF_ROUTE_GUEST_AND_ROLLBACK',json.dumps({'isolatedGuest':True,'visibleReceipt':True,'rollbackRoute':'native','sameDocument':True,'physicalDevice':False}),flush=True)
  guest.close();browser.close()
finally:server.shutdown()
