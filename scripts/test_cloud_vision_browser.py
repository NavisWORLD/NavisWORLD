"""One-frame Gemma opt-in browser fixture, simulated camera and provider, not real inference."""
from pathlib import Path
from tempfile import TemporaryDirectory
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
import shutil
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
FIXTURE=r"""<!doctype html><video id="senses-preview" muted playsinline></video><dialog id="sheet"><div id="row"></div><div id="coaching"></div></dialog>
<script type="module">
import {mountCloudVision,VISION_MODEL,VISION_SCHEMA} from './docs/zeref-bio/cloud-vision-teacher.mjs';
import {mountCoachingCard} from './docs/zeref-brain/teacher-coaching.mjs';
import {saveProviderSettings,saveProviderKey,enableTurnTeacher,providerById} from './docs/onyxx-providers.mjs';
const p=providerById('cloudflare-workers-ai'),endpoint=p.defaultEndpoint.replace('ACCOUNT_ID','a'.repeat(32));
const settings={providerId:p.id,endpoint,model:VISION_MODEL};
saveProviderSettings(localStorage,settings);saveProviderKey(localStorage,p.id,'fixture_token_123456789012345',endpoint);enableTurnTeacher(localStorage,settings);
window.calls=[];window.estimate=null;window.delay=false;
window.addEventListener('zeref-cloud-vision-ask',e=>{window.estimate=e.detail;const target=document.getElementById('coaching');target.replaceChildren();mountCoachingCard(document,target,{question:'What do you see?',vision:e.detail,kept:true});});
window.fetch=async(url,init)=>{
 const path=new URL(url).pathname;
 if(path.endsWith('live-vision-capabilities')){calls.push({kind:'live-capability'});return Response.json({schema:VISION_SCHEMA,model:VISION_MODEL,max_side:384,max_jpeg_bytes:98304,upstream_request:false,consent:'explicit-live-vision-session/v1',min_interval_ms:30000,max_frames:12});}
 if(path.endsWith('live-vision-chat/completions')){const body=JSON.parse(init.body);calls.push({kind:'live-post',body});return Response.json({schema:VISION_SCHEMA,model:VISION_MODEL,label:'ESTIMATE',source:'TEACHER_NOT_BEAST_VOICE',description:'A red rectangle on white.'});}
 if(path.endsWith('vision-capabilities')){
  calls.push({kind:'capability'});
  if(window.delay)await new Promise(r=>setTimeout(r,400));
  return Response.json({schema:VISION_SCHEMA,model:VISION_MODEL,max_side:384,max_jpeg_bytes:98304,upstream_request:false});
 }
 if(!path.endsWith('vision-chat/completions'))throw Error('unexpected fetch');
 const body=JSON.parse(init.body);calls.push({kind:'post',body});
 return Response.json({schema:VISION_SCHEMA,model:VISION_MODEL,label:'ESTIMATE',source:'TEACHER_NOT_BEAST_VOICE',description:'A red rectangle on white.'});
};
const canvas=document.createElement('canvas');canvas.width=64;canvas.height=48;const ctx=canvas.getContext('2d');
const draw=()=>{ctx.fillStyle='white';ctx.fillRect(0,0,64,48);ctx.fillStyle='red';ctx.fillRect(12,12,39,25);};
draw();setInterval(draw,100);const stream=canvas.captureStream(15),v=document.querySelector('video');
v.srcObject=stream;await v.play();const sheet=document.querySelector('dialog');sheet.showModal();
mountCloudVision(document.getElementById('row'),sheet);mountCoachingCard(document,document.getElementById('coaching'),{question:'What do you see?'});window.ready=true;
window.stopCamera=()=>{stream.getVideoTracks()[0].stop();window.dispatchEvent(new Event('zeref-senses-state'));};
</script>"""
with TemporaryDirectory() as d:
    root=Path(d)
    for f in ['docs/onyxx-providers.mjs','docs/zeref-brain/cloud-teacher-numeric.mjs','docs/zeref-brain/cloud-teacher-sensor-shadow.mjs','docs/zeref-bio/cloud-vision-teacher.mjs','docs/zeref-bio/live-vision-session.mjs','docs/zeref-brain/teacher-coaching.mjs']:
        dest=root/f;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(ROOT/f,dest)
    (root/'fixture.html').write_text(FIXTURE)
    srv=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root))
    Thread(target=srv.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            with p.chromium.launch(headless=True) as browser:
                page=browser.new_page(viewport={'width':390,'height':844})
                page.goto(f'http://127.0.0.1:{srv.server_port}/fixture.html')
                page.wait_for_function('window.ready===true')
                preview=page.get_by_role('button',name='Preview one frame for Gemma')
                send=page.get_by_role('button',name='Send this frame to Gemma (opt in)')
                discard=page.get_by_role('button',name='Discard frame')
                assert send.is_disabled()
                coach=page.get_by_role('button',name='Open camera teaching')
                assert not coach.is_visible()
                page.get_by_text('Teach Zeref what the camera sees',exact=True).click()
                assert coach.is_visible() and coach.get_attribute('data-permissions-open')==''
                assert page.evaluate('calls.length')==0
                preview.click();assert send.is_enabled();assert page.evaluate('calls.length')==0
                discard.click();assert send.is_disabled();assert page.evaluate('calls.length')==0
                preview.click();send.click()
                page.wait_for_function('window.estimate!==null')
                result=page.evaluate('({calls,estimate,src:document.querySelector("img").getAttribute("src")})')
                assert [v['kind'] for v in result['calls']]==['capability','post'],result['calls']
                packet=result['calls'][1]['body']
                assert set(packet)=={'model','schema','consent','jpeg'} and packet['jpeg'].startswith('/9j/')
                assert packet['consent']=='explicit-selected-frame/v1'
                assert page.get_by_text('Camera teacher estimate · not Zeref speech',exact=True).is_visible()
                assert not page.get_by_text('A red rectangle on white.',exact=True).is_visible()
                page.get_by_text('Camera teacher estimate · not Zeref speech',exact=True).click()
                assert page.get_by_text('A red rectangle on white.',exact=True).is_visible()
                assert not page.get_by_role('button',name='Open camera teaching').count()
                assert result['estimate']['source']=='TEACHER_NOT_BEAST_VOICE' and 'jpeg' not in result['estimate'] and result['src'] is None
                page.evaluate('window.delay=true')
                preview.click();send.click()
                page.wait_for_function('calls.length===3')
                discard.click();page.wait_for_timeout(500)
                assert page.evaluate('calls.filter(x=>x.kind==="post").length')==1
                live=page.get_by_role('button',name='Start live vision (12 frames per session)')
                assert live.is_disabled()
                page.get_by_text('I consent to automatic camera snapshots',exact=False).click()
                assert live.is_disabled()
                preview.click();assert live.is_enabled()
                live.click()
                page.wait_for_function('window.__zerefLiveVisionState?.().fresh===true')
                info=page.evaluate('window.__zerefLiveVisionForTurn()');assert info['active'] and info['estimate']['liveSession'] is True
                assert page.evaluate('window.__zerefLiveVisionCurrent().estimate.atMs')==info['estimate']['atMs']
                assert page.evaluate('calls.filter(x=>x.kind==="live-post").length')==1
                assert page.evaluate('calls.find(x=>x.kind==="live-post").body.consent')=='explicit-live-vision-session/v1'
                assert page.get_by_role('button',name='Stop sharing live camera snapshots with the cloud teacher').is_visible()
                page.get_by_role('button',name='Stop live vision',exact=True).click()
                assert not page.evaluate('window.__zerefLiveVisionState().active')
                assert page.evaluate('window.__zerefLiveVisionForTurn()')['estimate'] is None
                assert page.evaluate('window.__zerefLiveVisionCurrent().estimate') is None
                assert page.evaluate('calls.filter(x=>x.kind==="live-post").length')==1
                preview.click();page.evaluate('window.stopCamera()');assert send.is_disabled()
                assert page.evaluate('calls.filter(x=>x.kind==="post").length')==1
                print('CLOUD_VISION_BROWSER_FIXTURE: one explicit selected JPEG, discard/revoke no upload, temporary estimate only; simulated provider')
    finally:
        srv.shutdown()
