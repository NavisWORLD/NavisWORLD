"""Observe the real atlas, camera and world through the Call UI without a model or network."""
import os, json, sys
from bench_world_v2 import server, url, wait
from playwright.sync_api import sync_playwright

def run():
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('PLAYWRIGHT_CHROMIUM_EXECUTABLE'))
        page=browser.new_page(viewport={"width":390,"height":844},has_touch=True)
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.route("https://**/*",lambda r:r.abort())
        page.add_init_script("Object.defineProperty(navigator,'deviceMemory',{get:()=>1})")
        page.goto(url)
        origin=page.evaluate("performance.timeOrigin")
        page.fill('#msg','Unsent')
        page.click('#call-open')
        page.wait_for_selector('#moon-actor .za-shell[data-za-atlas=ready]')
        wait(page,"document.querySelectorAll('img.trail').length===4 && [...document.querySelectorAll('img.trail')].every(n=>n.naturalWidth)")
        page.evaluate("""()=>{
          const actor=document.querySelector('#moon-actor'), scene=document.querySelector('#moon-scene');
          const stage=document.querySelector('.trail.bed'),frames=new Set(),views=new Set();
          window.trace=[];
          window.proof=()=>({frames:frames.size,views:views.size,tracks:+scene.dataset.footfalls||0});
          new MutationObserver(()=>{
            const frame=actor.dataset.frame;
            if(/^[12]-/.test(frame)){
              frames.add(getComputedStyle(actor.querySelector('.za-sprite')).backgroundPosition);
              views.add(stage.style.transform);
            }
            if(trace.length<180)trace.push([frame,scene.dataset.surface,window.__zerefCallBody?.read()?.outcome.action]);
          }).observe(actor,{attributes:true,attributeFilter:['data-frame']})
        }""")
        wait(page,"proof().frames>=5 && proof().views>=6 && proof().tracks>=2",350)
        assert page.locator('#moon-scene canvas').count()==0
        if '--shots' in sys.argv:
            page.screenshot(path='meadow.png')
        page.evaluate('window.__zerefSetPeakBusy(true)')
        count=page.evaluate('trace.length')
        wait(page,f'trace.length>{count+6}')
        assert page.locator('.trail.trees').is_visible()
        page.evaluate('window.__zerefSetPeakBusy(false)')
        page.click('#island-name')
        page.locator('#destinations button').nth(2).click()
        wait(page,"document.querySelector('#moon-scene').dataset.trails==='2'")
        wait(page,"[...document.querySelectorAll('img.trail')].every(n=>n.naturalWidth)")
        if '--shots' in sys.argv:
            page.screenshot(path='cavern.png')
        result=page.evaluate("({ ...proof(),samples:trace.slice(0,30) })")
        page.click('#call-end')
        assert page.input_value('#msg')=='Unsent'
        assert page.evaluate('performance.timeOrigin')==origin
        assert page.locator('.trail').count()==0
        assert not errors,errors
        print(json.dumps(dict(browser=browser.version,fixture="390x844 Chromium, 1 GiB device hint",refreshes=0,peakMotion=True,**result)))
        browser.close()

if __name__=='__main__':
    try:
        run()
    finally:
        server.shutdown()
