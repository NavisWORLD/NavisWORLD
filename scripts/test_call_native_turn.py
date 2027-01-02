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
  teacher_posts=[]
  teacher_status=[200]
  teacher_text='A tree is a woody plant with a trunk.'
  url=f'http://127.0.0.1:{server.server_port}'
  def remote_teacher(route):
   headers={'access-control-allow-origin':url,'access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'content-type,authorization'}
   if route.request.method=='OPTIONS':route.fulfill(status=204,headers=headers)
   elif route.request.url.endswith('/api/tags'):route.fulfill(status=200,headers=headers,json={'models':[{'name':'fixture-cloud:1'}]})
   else:
    teacher_posts.append(json.loads(route.request.post_data));route.fulfill(status=teacher_status[0],headers=headers,json={'message':{'content':teacher_text},'done':True})
  page.route('https://call-teacher.test/**',remote_teacher)
  page.add_init_script("""
    window.callTestSpoken=[];window.callTestStarted=0;window.callTestPrompt='What is a tree?';
    class FakeRecognition{
      start(){window.callTestStarted++;const attempt=window.callTestStarted;setTimeout(()=>{this.onstart?.();if(attempt===1)setTimeout(()=>{const item=[{transcript:window.callTestPrompt}];item.isFinal=true;this.onresult?.({results:[item]});},10)},10);}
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
  assert page.locator('#quick-talk-study').get_attribute('aria-pressed')=='false'
  page.click('#quick-talk-study');assert page.locator('#quick-talk-study').get_attribute('aria-pressed')=='true'
  page.click('#quick-talk-study');assert page.locator('#quick-talk-study').get_attribute('aria-pressed')=='false'
  page.click('#quick-talk-voice');assert page.locator('#quick-talk-voice').get_attribute('aria-pressed')=='true'
  page.click('#quick-talk-voice');assert page.locator('#quick-talk-voice').get_attribute('aria-pressed')=='false'
  assert page.evaluate('callTestStarted')==0
  page.fill('#msg','Keep this separate Talk draft')
  page.click('#settings-open');page.click('#device-compute-toggle')
  page.locator('#advanced-providers > summary').click()
  page.select_option('#provider-select','ollama-byok-relay')
  page.fill('#provider-endpoint','https://call-teacher.test')
  page.fill('#provider-model','fixture-cloud:1')
  page.fill('#provider-key','fixture-turn-help-key');page.locator('#provider-key').press('Tab')
  page.click('#provider-test');wait("document.getElementById('provider-status').textContent.includes('Connected')",30)
  page.select_option('#provider-catalog','fixture-cloud:1');page.check('#provider-turn-teacher')
  assert teacher_posts==[]
  page.click('#settings-close')
  page.click('#call-open')
  wait('!!window.__zerefCallBody?.read() && !!window.__zerefCall',30)
  assert page.locator('#call-draft').count()==1 and page.locator('#call-mic-numbers').count()==1 and page.locator('#call-profile').count()==1
  assert page.evaluate('!window.__zerefDeviceRuntimeStatus().brain')
  origin=page.evaluate('performance.timeOrigin')
  page.click('#moon-settings');page.check('#body-teach');page.click('#call-mic-numbers')
  wait('!!window.__zerefCall.freshAudioSummary()',20);page.click('#moon-settings')
  # Explicit hands-free opt-in: actual native reply completes before second listening pass.
  assert page.locator('#quick-call-study').get_attribute('aria-pressed')=='false'
  assert page.locator('#call-hands-free').get_attribute('aria-pressed')=='false'
  page.click('#moon-settings');page.click('#call-hands-free');page.click('#moon-settings')
  wait("document.getElementById('call-line').textContent.trim().length>0 && callTestStarted===2 && document.getElementById('call-draft').value===''" )
  assert page.locator('#call-hands-free').get_attribute('aria-pressed')=='true'
  page.click('#moon-settings');page.click('#call-hands-free');page.click('#moon-settings')
  assert page.locator('#call-hands-free').get_attribute('aria-pressed')=='false'
  page.wait_for_timeout(850)
  assert page.evaluate('callTestStarted')==2
  reply=page.locator('#call-line').text_content()
  spoken=page.evaluate('callTestSpoken.slice()')
  assert norm(''.join(spoken))==norm(reply),(spoken,reply)
  wait("document.getElementById('call-teacher').querySelector('details')!==null")
  assert not page.locator('#call-teacher details').evaluate('(e)=>e.open')
  assert not page.locator('#call-teacher').get_by_text(teacher_text,exact=True).is_visible()
  page.locator('#call-teacher summary').click()
  assert page.locator('#call-teacher').get_by_text(teacher_text,exact=True).is_visible()
  assert 'Teacher answer' in page.locator('#call-teacher summary').text_content()
  assert len(teacher_posts)==1 and teacher_text not in ''.join(spoken),teacher_posts
  assert page.input_value('#msg')=='Keep this separate Talk draft'
  assert page.evaluate('callTestStarted')==2
  assert page.evaluate('window.__zerefDeviceRuntimeStatus().route')=='native'
  assert page.locator('#log .msg.him').count()>=1
  receipt=page.locator('#log .msg.him').first.locator('details.receipt-details:not(.zeref-teacher-coaching)').text_content()
  assert 'opted-in Call mic window' in receipt and 'durable matrix writes 1' in receipt,receipt
  assert 'Browser turn timing (ms, monotonic;' in receipt and 'nativeFirstPieceMs ' in receipt and 'turnToVisibleMs ' in receipt,receipt
  assert page.evaluate('performance.timeOrigin')==origin
  # Second turn tests typed fallback and per-call voice mute, not a fake answer.
  page.click('#moon-settings');page.click('#call-voice');page.click('#moon-settings')
  teacher_status[0]=402
  page.fill('#call-draft','What is a flower?');page.click('#call-send')
  wait("document.getElementById('call-draft').value==='' && document.getElementById('call-state').textContent.includes('muted')")
  assert page.evaluate('callTestSpoken.slice()')==spoken
  assert page.locator('#call-teacher').is_hidden() and len(teacher_posts)==2
  assert page.input_value('#msg')=='Keep this separate Talk draft'
  assert page.evaluate('performance.timeOrigin')==origin
  page.click('#call-end');assert page.evaluate('!window.__zerefCall.freshAudioSummary()')
  page.fill('#msg','Hello Zeref')
  count=page.locator('#log .msg.him details').count()
  page.click('#send')
  wait(f"document.querySelectorAll('#log .msg.him details').length>{count} && !window.__zerefPeakBusy")
  talk=page.locator('#log .msg.him').last
  talkReceipt=talk.locator('details.receipt-details:not(.zeref-teacher-coaching)').text_content()
  assert 'turnToVisibleMs ' in talkReceipt and 'contextPackMs ' in talkReceipt and 'durable matrix writes 1' in talkReceipt and page.evaluate('window.__zerefDeviceRuntimeStatus().route')=='native'
  assert page.evaluate('performance.timeOrigin')==origin
  # Auto Talk is native-initiated speech/text, never recognition or a fabricated user message.
  teacher_status[0]=200
  page.click('#settings-open');page.locator('#advanced-providers > summary').click() if not page.locator('#advanced-providers').evaluate('(e)=>e.open') else None
  page.check('#provider-turn-teacher');assert page.locator('#provider-turn-teacher').is_checked();page.click('#settings-close')
  auto_user_count=page.locator('#log .msg.me').count()
  auto_posts=len(teacher_posts); prior_started=page.evaluate('callTestStarted')
  page.click('#talk-auto-talk')
  wait("Array.from(document.querySelectorAll('#log .msg.him .meta')).at(-1)?.textContent.includes('Auto Talk') && !window.__zerefPeakBusy")
  first_auto=page.locator('#log .msg.him').last
  first_auto_receipt=first_auto.locator('details.receipt-details:not(.zeref-teacher-coaching)').text_content()
  assert 'Zeref-initiated native turn' in first_auto_receipt and 'durable matrix writes 1' in first_auto_receipt
  assert page.locator('#log .msg.me').count()==auto_user_count and page.evaluate('callTestStarted')==prior_started
  page.click('#talk-auto-talk');assert page.locator('#talk-auto-talk').get_attribute('aria-pressed')=='false'
  own=page.evaluate("""async()=>{const M=await import('./zeref-brain/git-memory.mjs?v=memory1-garden1-retention1-autorecall1-lived1');const rows=await M.readMemoryEvents(),entry=rows.findLast(r=>r.type==='zeref_autonomous_turn');const c=JSON.parse(entry.content);const result=await M.retrieveMemoryContextBounded('What did you say earlier?',{limit:5});return {prompt:c.prompt,response:c.response,recalled:result.text.includes('Zeref autonomous experience #'+entry.sequence+' (prior native speech; no user prompt; not taught or verified fact)')};}""")
  assert own['prompt'] is None and own['response']==first_auto.locator('.text').text_content() and own['recalled'],own
  # In Call, the same control generates captions and the identical borrowed speech if Voice is on.
  page.click('#call-open');wait('!!window.__zerefCallBody?.read()',30)
  assert page.locator('#call-auto-talk').get_attribute('aria-pressed')=='false'
  auto_spoken_before=page.evaluate('callTestSpoken.length')
  count=page.locator('#log .msg.him').count()
  page.click('#call-auto-talk')
  wait(f"document.querySelectorAll('#log .msg.him').length>{count} && !window.__zerefPeakBusy")
  auto_call=page.locator('#log .msg.him').last
  assert 'Auto Talk' in auto_call.locator('.meta').text_content()
  assert 'durable matrix writes 1' in auto_call.locator('details.receipt-details:not(.zeref-teacher-coaching)').text_content()
  # Device utterances are asynchronous and may contain multiple prosody
  # segments; wait for the actual speech_end transition, not merely the first.
  wait(f'callTestSpoken.length>{auto_spoken_before} && document.getElementById("call-state").textContent.includes("Your turn.") && !window.speechSynthesis.speaking',30)
  native_auto=auto_call.locator('.text').text_content()
  auto_segments=page.evaluate(f'callTestSpoken.slice({auto_spoken_before})')
  assert norm(''.join(auto_segments))==norm(native_auto),(auto_segments,native_auto)
  assert page.locator('#call-line').text_content()==native_auto
  assert page.locator('#log .msg.me').count()==auto_user_count and page.evaluate('callTestStarted')==prior_started and len(teacher_posts)==auto_posts
  page.click('#call-auto-talk');assert page.locator('#talk-auto-talk').get_attribute('aria-pressed')=='false'
  page.click('#call-end')
  assert page.evaluate('performance.timeOrigin')==origin
  lived=page.evaluate("""async()=>{const m=await import('./zeref-brain/git-memory.mjs?v=memory1-garden1-retention1-autorecall1-lived1');const rows=await m.readMemoryEvents(), native=rows.filter(r=>['zeref_turn','zeref_autonomous_turn'].includes(r.type)&&['zeref_pinned_brain','zeref_autonomous_speech'].includes(r.metadata?.source)), carried=native.map(r=>({hash:r.hash,s:JSON.parse(r.content).livedExchange}));const latest=await m.latestLocalLivedExchange();return {count:carried.length,all:carried.every((r,i)=>r.s&&r.s.previous===(carried[i-1]?.hash??null)&&r.s.fromStep===(carried[i-1]?.s.snapshot.step??0)&&!r.s.productionRouted),step:latest?.lived.snapshot.step,expected:carried.reduce((n,r)=>n+(r.s?.roles.length??0),0),applied:carried.flatMap(r=>r.s?.receipts??[]).filter(x=>x.applied).length,index:latest?.hash===carried.at(-1)?.hash,weightsChanged:carried.some(r=>r.s?.pinnedWeightsChanged),hash:latest?.hash};}""")
  assert lived['count']>=5 and lived['all'] and lived['step']==lived['expected'] and lived['applied']>0 and lived['index'] and not lived['weightsChanged'],lived
  # A separate same-origin document reads the durable pointer, without loading another native graph.
  cold=page.context.new_page();cold.route(url+'/lived-readback-fixture',lambda r:r.fulfill(content_type='text/html',body='<html><title>Local readback fixture</title></html>'));cold.goto(url+'/lived-readback-fixture')
  cold_state=cold.evaluate("""async()=>{const m=await import('/zeref-brain/git-memory.mjs?v=memory1-garden1-retention1-autorecall1-lived1');return await m.latestLocalLivedExchange()}""")
  assert cold_state['hash']==lived['hash'] and cold_state['lived']['snapshot']['step']==lived['step']
  shadow=cold.evaluate("""async()=>{const m=await import('/zeref-brain/git-memory.mjs?v=memory1-garden1-retention1-autorecall1-lived1'),s=await import('/zeref-brain/lived-carry-shadow.mjs');const prior=await m.latestLocalLivedExchange(),before=JSON.stringify(prior);const answer=await s.livedCarryShadow({snapshot:prior.lived.snapshot,text:'What do you remember?',messageBias:.125});const reread=await m.latestLocalLivedExchange();return {answer,unchanged:before===JSON.stringify(reread),hash:prior.hash};}""")
  assert shadow['unchanged'] and shadow['hash']==lived['hash'] and shadow['answer']['fromStep']==lived['step'] and not shadow['answer']['productionRouted'] and not shadow['answer']['committed'],shadow
  print('LIVED_CARRY_BROWSER_SHADOW',json.dumps(shadow),flush=True)
  cold.close()
  print('LIVED_EXCHANGE_BROWSER_PROOF',json.dumps({**lived,'reopenedDocument':True,'productionRouted':False,'physicalIPhone':False}),flush=True)
  print('AUTO_TALK_NATIVE_PROOF',json.dumps({'talk':True,'call':True,'micStartsAdded':0,'cloudPostsAdded':0,'fakeUserBubbles':0,'ownSpeechRecall':True,'durableWritesEach':1,'stoppedInBothViews':True,'physicalIPhone':False}),flush=True)
  print('CALL_NATIVE_PROOF',json.dumps({'environment':'Chromium iPhone-sized; simulated recognition/synthesis callbacks and fake microphone; actual native graph','talkReply':talk.locator('.text').text_content(),'talkDurableWrites':1,'nativeReply':reply,'spokenSegments':spoken,'micGrounding':True,'durableWrite':1,'handsFreeRearmedOnce':True,'handsFreeStop':True,'quickStudyAndVoice':True,'secondTurnTyped':True,'talkDraftPreserved':True,'refreshes':0,'physicalIPhone':False}),flush=True)
  browser.close()
finally:server.shutdown()
