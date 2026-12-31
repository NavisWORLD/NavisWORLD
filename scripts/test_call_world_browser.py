"""Chromium only. Fake tracks, simulated memory hints and no remote services."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os, json
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

def run():
    root = Path(__file__).resolve().parents[1] / 'docs'
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(root)))
    Thread(target=server.serve_forever, daemon=True).start()
    results = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv('PLAYWRIGHT_CHROMIUM_EXECUTABLE'),
            args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
        for width, height, deny in [(390,844,False),(320,568,True),(844,390,True)]:
            page=browser.new_page(viewport={'width':width,'height':height},has_touch=True,
                reduced_motion='reduce' if deny else 'no-preference')
            page.set_default_timeout(12000)
            def wait(expr):
                for _ in range(200):
                    if page.evaluate(expr):
                        return
                    page.wait_for_timeout(50)
                raise AssertionError((expr,page.locator('#call-screen').inner_text(),errors))
            session=page.context.new_cdp_session(page)
            samples=[]
            def sample():
                samples.append(session.send('Runtime.getHeapUsage')['usedSize'])
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.route('https://**/*', lambda route: route.abort())
            page.add_init_script("""
              window.started=performance.now();window.attempts=0;window.tracks=[];
              const media=navigator.mediaDevices, acquire=media.getUserMedia.bind(media);
              media.getUserMedia=async opts=>{
                window.attempts++;
                if(window.deny)throw new DOMException('denied','NotAllowedError');
                const stream=await acquire(opts);tracks.push(...stream.getTracks());return stream
              };
              Object.defineProperty(navigator,'deviceMemory',{get:()=>1});
            """)
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            page.evaluate('(d)=>window.deny=d',deny)
            page.fill('#msg','keep this draft')
            sample()
            page.click('#call-open')
            wait("window.__zerefCallBody?.read()?.outcome.tick>1")
            page.wait_for_selector('#moon-actor .za-shell[data-za-atlas=ready]')
            assert page.evaluate('attempts')==0
            page.evaluate('window.marker=performance.now()')
            page.touchscreen.tap(round(width*.1),round(height*.32))
            wait("window.__zerefCallBody.read()?.outcome.action==='look'")
            sample()
            latency=round(page.evaluate('performance.now()-marker'))
            toy=page.locator('#moon-toy').bounding_box()
            page.mouse.move(toy['x']+toy['width']/2,toy['y']+toy['height']/2)
            page.mouse.down()
            page.mouse.move(width*.27,height*.6,steps=5)
            page.mouse.up()
            wait("window.__zerefCallBody.read()?.outcome.action==='approach'")
            wait("!!window.__zerefMicroContinuityReceipt?.last?.virtualBody")
            for button in ['#call-end','#call-camera','#call-listen','#moon-settings']:
                box=page.locator(button).bounding_box()
                assert box and box['y']>=0 and box['y']+box['height']<=height+1,box
            page.click('#call-camera')
            if deny:
                wait("document.getElementById('call-measured').textContent.includes('not given')")
            else:
                wait("!!window.__zerefFreshCallSight()")
            page.click('#moon-settings')
            page.check('#body-teach')
            page.click('#call-mic-numbers')
            if deny:
                wait("document.getElementById('call-sense').textContent.includes('not given')")
            else:
                wait("!!window.__zerefCall.freshAudioSummary()")
            sample()
            page.uncheck('#body-teach')
            assert page.evaluate("attempts===2 && tracks.every(t=>t.readyState==='ended') && !window.__zerefFreshCallSight() && !window.__zerefCall.freshAudioSummary()")
            page.click('#body-up')
            wait('window.__zerefCallBody.read()?.outcome.feedback===1')
            page.click('#body-home')
            wait("window.__zerefCallBody.read()?.outcome.action==='wave'")
            wait('window.__zerefMicroContinuityReceipt?.persisted>=8')
            verified = page.evaluate("""async () => {
                const mem=await import('./zeref-brain/git-memory.mjs');
                const events=await mem.readMemoryEvents();
                const check=await mem.verifyMemoryLedger(events);
                const fold=events.find(e=>e.type==='her54_micro_fold');
                const block=JSON.parse(fold.content);
                return {valid:check.valid,bytes:new TextEncoder().encode(fold.content).length,
                    frames:block.records.filter(r=>r.virtualBody).length};
            }""")
            assert verified['valid'] and 0<verified['bytes']<=65536 and verified['frames']>0,verified
            sample()
            page.click("#moon-settings")
            page.click("[data-gesture=jump]")
            wait("window.__zerefCallBody.read()?.outcome.action==='jump'")
            # Hidden pages drop the active packet and cancel the frame loop.
            page.evaluate('''Object.defineProperty(document,'hidden',{configurable:true,value:true});
                document.dispatchEvent(new Event('visibilitychange'))''')
            page.wait_for_timeout(250)
            assert page.evaluate('window.__zerefCallBody.read()===null')
            page.evaluate('''delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))''')
            wait('!!window.__zerefCallBody.read()')
            page.click('#call-end')
            assert page.input_value('#msg')=='keep this draft'
            assert page.evaluate("!window.__zerefCallBody && !!sessionStorage.getItem('cst-call-motion-v1') && performance.getEntriesByType('navigation').length===1")
            assert not errors,errors
            results.append(dict(size=[width,height],denied=deny,latencyMs=latency,tracks=page.evaluate('tracks.length'),refreshes=0,maxSampledJSHeapBytes=max(samples),browser=browser.version,fold=verified))
            page.close()
        browser.close()
    server.shutdown()
    return results
if __name__=='__main__':
    print(json.dumps(run(),indent=2))
