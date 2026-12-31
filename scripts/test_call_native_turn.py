"""Hosted Chromium: real native graph; simulated speech-recognition/synthesis device callbacks.

No physical microphone/speaker result. Call must preserve Talk draft and never
substitute teacher text. Fake media summaries use the existing opt-in route.
"""
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import json,time,os
root=Path(__file__).resolve().parents[1]/'docs'
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
def norm(x):return ' '.join(x.split())
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.getenv('PLAYWRIGHT_CHROMIUM_EXECUTABLE'),args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
  page=browser.new_context(**pw.devices['iPhone 15 Pro']).new_page()
  page.route('https://**/*',lambda route:route.abort())
  page.add_init_script("""
    window.callTestSpoken=[];window.callTestStarted=0;window.callTestPrompt='Hello Zeref';
    class FakeRecognition{
      start(){window.callTestStarted++;setTimeout(()=>{this.onstart?.();setTimeout(()=>{const item=[{transcript:window.callTestPrompt}];item.isFinal=true;this.onresult?.({results:[item]});},10)},10);}
      abort(){} stop(){}
    }
    Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:FakeRecognition});
    Object.defineProperty(window,'webkitSpeechRecognition',{configurable:true,value:FakeRecognition});
    Object.defineProperty(window,'SpeechSynthesisUtterance',{configurable:true,value:class{constructor(text){this.text=text}}});
    Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{speaking:false,getVoices:()=>[],addEventListener(){},cancel(){this.speaking=false;},speak(u){this.speaking=true;callTestSpoken.push(u.text);setTimeout(()=>{u.onstart?.();this.speaking=false;u.onend?.();},20);}}});
  """)
  page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='load')
  def wait(expr,seconds=180):
   deadline=time.monotonic()+seconds
   while time.monotonic()<deadline:
    if page.evaluate(expr):return
    page.wait_for_timeout(100)
   raise AssertionError((expr,page.locator('#call-state').text_content(),page.locator('#brain-line').text_content()))
  page.fill('#msg','Keep this separate Talk draft')
  page.click('#settings-open');page.click('#device-compute-toggle');page.click('#settings-close')
  page.click('#call-open')
  wait('!!window.__zerefCallBody?.read() && !!window.__zerefCall',30)
  assert page.locator('#call-draft').count()==1 and page.locator('#call-mic-numbers').count()==1 and page.locator('#call-profile').count()==1
  assert page.evaluate('!window.__zerefDeviceRuntimeStatus().brain')
  origin=page.evaluate('performance.timeOrigin')
  page.click('#moon-settings');page.check('#body-teach');page.click('#call-mic-numbers')
  wait('!!window.__zerefCall.freshAudioSummary()',20);page.click('#moon-settings')
  # User explicitly taps Mic; final callback wakes the actual mouth, then sends.
  page.click('#call-listen')
  wait("document.getElementById('call-line').textContent.trim().length>0 && document.getElementById('call-state').textContent.includes('Your turn') && document.getElementById('call-draft').value===''")
  reply=page.locator('#call-line').text_content()
  spoken=page.evaluate('callTestSpoken.slice()')
  assert norm(''.join(spoken))==norm(reply),(spoken,reply)
  assert page.input_value('#msg')=='Keep this separate Talk draft'
  assert page.evaluate('callTestStarted')==1
  assert page.evaluate('window.__zerefDeviceRuntimeStatus().route')=='native'
  assert page.locator('#log .msg.him').count()>=1
  receipt=page.locator('#log .msg.him').first.locator('details').text_content()
  assert 'opted-in Call mic window' in receipt and 'durable matrix writes 1' in receipt,receipt
  assert page.evaluate('performance.timeOrigin')==origin
  # Second turn tests typed fallback and per-call voice mute, not a fake answer.
  page.click('#moon-settings');page.click('#call-voice');page.click('#moon-settings')
  page.fill('#call-draft','What is a tree?');page.click('#call-send')
  wait("document.getElementById('call-draft').value==='' && document.getElementById('call-state').textContent.includes('muted')")
  assert page.evaluate('callTestSpoken.slice()')==spoken
  assert page.input_value('#msg')=='Keep this separate Talk draft'
  assert page.evaluate('performance.timeOrigin')==origin
  page.click('#call-end');assert page.evaluate('!window.__zerefCall.freshAudioSummary()')
  page.fill('#msg','Hello Zeref')
  count=page.locator('#log .msg.him details').count()
  page.click('#send')
  wait(f"document.querySelectorAll('#log .msg.him details').length>{count} && !window.__zerefPeakBusy")
  talk=page.locator('#log .msg.him').last
  talkReceipt=talk.locator('details').text_content()
  assert 'durable matrix writes 1' in talkReceipt and page.evaluate('window.__zerefDeviceRuntimeStatus().route')=='native'
  assert page.evaluate('performance.timeOrigin')==origin
  print('CALL_NATIVE_PROOF',json.dumps({'environment':'Chromium iPhone-sized; simulated recognition/synthesis callbacks and fake microphone; actual native graph','talkReply':talk.locator('.text').text_content(),'talkDurableWrites':1,'nativeReply':reply,'spokenSegments':spoken,'micGrounding':True,'durableWrite':1,'secondTurnTyped':True,'talkDraftPreserved':True,'refreshes':0,'physicalIPhone':False}),flush=True)
  browser.close()
finally:server.shutdown()
