"""Phone-sized Chromium actual device worker and controlled provider lesson.
No real cloud account, no physical iPhone, no external credentials or network."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json, time
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parents[1]/"docs"
server=ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}"
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch()
  page=browser.new_page(**pw.devices["iPhone 15 Pro"])
  page.route("https://**/*",lambda route:route.fulfill(status=503,body=""))
  requests=[]
  def teacher(route):
   requests.append({"method":route.request.method,"url":route.request.url,"body":route.request.post_data,"auth":route.request.headers.get("authorization")})
   headers={"access-control-allow-origin":origin,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type,authorization"}
   if route.request.method=="OPTIONS": route.fulfill(status=204,headers=headers)
   elif route.request.url.endswith("/api/tags"):route.fulfill(status=200,headers=headers,json={"models":[{"name":"fixture-teacher:1"},{"name":"fixture-teacher:2"},{"name":"other:4b"}]})
   else:
    route.fulfill(status=200,headers={**headers,"content-type":"application/x-ndjson"},body='{"message":{"content":"Plants use light to make sugars."},"done":true}\n')
  page.route("https://teacher.test/**",teacher)
  page.goto(origin+"/index.html")
  page.evaluate("window.__cloudDeviceDocument=true")
  page.click("#settings-open")
  expect(page.locator("#device-compute-toggle")).to_be_visible()
  assert page.evaluate("window.__zerefDeviceStudyReceipt??null") is None
  page.click("#device-compute-toggle")
  deadline=time.monotonic()+25
  while time.monotonic()<deadline and not page.evaluate("window.__zerefDeviceStudyReceipt?.parityVerified===true"):
   page.wait_for_timeout(100)
  assert page.evaluate("window.__zerefDeviceStudyReceipt?.parityVerified===true"), "Actual worker receipt did not arrive within 25 seconds"
  proposal=page.evaluate("window.__zerefDeviceStudyReceipt")
  assert proposal["workerTasks"]==1 and proposal["trainingStatus"]=="candidate_not_trained"
  taken=page.evaluate("window.__zerefTakeDeviceStudyProposal()")
  assert taken["topic"]==proposal["topic"]
  assert page.evaluate("window.__zerefTakeDeviceStudyProposal()") is None
  page.click("#device-compute-toggle")
  assert page.evaluate("window.__zerefDeviceStudyReceipt??null") is None
  assert page.evaluate("window.__zerefDeviceCompute.activeWorkers")==0
  page.locator("#advanced-providers > summary").click()
  expect(page.locator("#provider-select option").first).to_be_attached()
  page.select_option("#provider-select","ollama-gateway")
  page.fill("#provider-endpoint","https://teacher.test")
  page.fill("#provider-model","fixture-teacher:1")
  page.click("#provider-test")
  expect(page.locator("#provider-status")).to_contain_text("separate gateway token")
  page.fill("#provider-key","fixture-gateway-token")
  page.locator("#provider-key").press("Tab")
  page.click("#provider-test")
  expect(page.locator("#provider-status")).to_contain_text("Connected",timeout=10000)
  assert page.locator("#provider-catalog option").count()==4
  page.select_option("#provider-catalog","fixture-teacher:2")
  assert page.input_value("#provider-model")=="fixture-teacher:2"
  page.fill("#provider-prompt","Explain photosynthesis.")
  page.click("#provider-ask")
  expect(page.locator("#provider-status")).to_contain_text("Confirm this request")
  assert not any(r["method"]=="POST" for r in requests)
  page.check("#provider-charge")
  page.click("#provider-ask")
  expect(page.locator("#provider-status")).to_contain_text("Teacher candidate saved locally",timeout=20000)
  saved=page.evaluate("localStorage.getItem('zeref-pending-teacher-v1')")
  assert "TEACHER_NOT_BEAST_VOICE" in saved and "Plants use light" in saved
  assert "fixture-gateway-token" not in saved
  assert all(r["auth"]=="Bearer fixture-gateway-token" for r in requests if r["method"]!="OPTIONS")
  assert any(r["method"]=="POST" and "Explain photosynthesis." in (r["body"] or "") for r in requests)
  assert not any("private" in (r["body"] or "").lower() for r in requests)
  requests.clear()
  page.select_option("#provider-select","ollama-byok-relay")
  page.fill("#provider-endpoint","https://teacher.test")
  page.fill("#provider-model","fixture-teacher:1")
  page.click("#provider-test")
  expect(page.locator("#provider-status")).to_contain_text("your own Ollama key")
  # Safari autofill can populate a field without the expected change event.
  # A malformed public key must not go over the network or replace saved keys.
  page.fill("#provider-key","ssh-ed25519 example")
  page.click("#provider-test")
  expect(page.locator("#provider-status")).to_contain_text("Nothing was sent")
  assert not requests
  page.locator("#provider-key").evaluate("(e)=>e.value='Bearer fixture-visitor-own-key'")
  page.click("#provider-test")
  expect(page.locator("#provider-status")).to_contain_text("Connected",timeout=10000)
  assert page.input_value("#provider-key")==""
  assert "Key saved" in page.get_attribute("#provider-key","placeholder")
  assert all(r["auth"]=="Bearer fixture-visitor-own-key" for r in requests if r["method"]!="OPTIONS")
  assert "fixture-visitor-own-key" not in page.evaluate("localStorage.getItem('zeref-pending-teacher-v1')")
  page.select_option("#provider-catalog","other:4b")
  assert page.input_value("#provider-model")=="other:4b"
  # New cloud card appears above resident models, shares the exact verified
  # provider selection, and only enables the already disclosed turn consent.
  page.locator("#model-shelf-settings > summary").click()
  shelf=page.locator("#cloud-mode-card")
  expect(shelf).to_be_visible(timeout=20000)
  expect(shelf.locator("button.brain-go")).to_have_text("Load cloud mode")
  expect(shelf.locator(".cloud-mode-status")).to_contain_text("ready to enable")
  shelf.locator("button.brain-go").click()
  expect(shelf.locator("button.brain-go")).to_have_text("Stop cloud mode")
  expect(page.locator("#provider-turn-teacher")).to_be_checked()
  assert not any(r["method"]=="POST" for r in requests)
  assert page.evaluate("window.__zerefLocalModel?.active!==true")
  page.select_option("#provider-select","ollama-gateway")
  expect(shelf.locator("button.brain-go")).to_have_text("Stop cloud mode")
  page.select_option("#provider-select","ollama-byok-relay")
  expect(page.locator("#provider-turn-teacher")).to_be_checked()
  expect(shelf.locator("button.brain-go")).to_have_text("Stop cloud mode")
  shelf.locator("button.brain-go").click()
  expect(shelf.locator("button.brain-go")).to_have_text("Load cloud mode")
  assert not page.locator("#provider-turn-teacher").is_checked()

  page.select_option("#provider-select","ollama-gateway")
  assert page.input_value("#provider-endpoint")=="https://teacher.test"
  assert page.input_value("#provider-model")=="fixture-teacher:2"
  page.select_option("#provider-select","ollama-byok-relay")
  assert page.input_value("#provider-model")=="other:4b"
  assert page.evaluate("window.__zerefLocalModel?.active!==true")
  assert page.evaluate("window.__cloudDeviceDocument===true")
  # A cold provider/profile has no cached list; the shelf opens Settings
  # and never submits a request or enables a credential automatically.
  shelf.locator("button.brain-go").click()
  expect(page.locator("#provider-status")).to_contain_text("Choose your cloud model and test connection")
  assert not page.locator("#provider-turn-teacher").is_checked()
  print("DEVICE_STUDY_BROWSER",json.dumps({"proposal":proposal,"consented":True,"revoked":True,"providerFixtureQueued":True,"physicalDevice":False,"noReload":True}),flush=True)
  page.click("#provider-test")
  expect(page.locator("#provider-status")).to_contain_text("Connected",timeout=15000)
  page.select_option("#provider-catalog","other:4b")
  page.check("#provider-turn-teacher")
  expect(shelf.locator("button.brain-go")).to_have_text("Stop cloud mode")
  old_posts=len([r for r in requests if r["method"]=="POST"])
  page.locator("#settings-close").click()
  expect(page.locator("#settings-sheet")).not_to_be_visible()
  page.reload(wait_until="load")
  expect(page.locator("#mouth-line")).to_contain_text("Cloud teacher assist enabled",timeout=20000)
  # Reload may restore the Settings route; keep the existing sheet if open.
  if not page.locator("#settings-sheet").is_visible():
   page.click("#settings-open")
  if not page.locator("#model-shelf-settings").evaluate("(e)=>e.open"):
   page.locator("#model-shelf-settings > summary").click()
  expect(page.locator("#cloud-mode-card button.brain-go")).to_have_text("Stop cloud mode",timeout=20000)
  assert old_posts==len([r for r in requests if r["method"]=="POST"])
  page.locator("#cloud-mode-card button.brain-go").click()
  expect(page.locator("#cloud-mode-card button.brain-go")).to_have_text("Load cloud mode")
  print("CLOUD_MODE_RELOAD",json.dumps({"selectedAcrossReload":True,"automaticPost":False,"explicitStop":True}),flush=True)
  browser.close()
finally:server.shutdown()
