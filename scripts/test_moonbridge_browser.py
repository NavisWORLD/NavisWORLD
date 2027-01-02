"""Drive the public Call controls in an isolated, low-memory browser profile."""
import json, os, sys
from playwright.sync_api import sync_playwright
from bench_world_v2 import server, url, wait


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE"))
        page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route("https://**/*", lambda r: r.abort())
        page.add_init_script("Object.defineProperty(navigator,'deviceMemory',{get:()=>1})")
        page.goto(url)
        origin = page.evaluate("performance.timeOrigin")
        page.fill('#msg', 'Keep this draft')
        page.click('#call-open')
        page.wait_for_selector('#moon-actor .za-shell[data-za-atlas=ready]')
        page.wait_for_selector('.trail.trees')
        page.evaluate("""()=>{
          const scene=document.querySelector('#moon-scene');
          const actor=document.querySelector('#moon-actor');
          window.steps=new Set(); window.planes=new Set();
          new MutationObserver(()=>{
            if(!scene.classList.contains('on-bridge'))return;
            if(/^[12]-/.test(actor.dataset.frame)) steps.add(actor.dataset.frame);
            planes.add(scene.querySelector('.planks')?.style.transform);
          }).observe(actor,{attributes:true,attributeFilter:['data-frame']})
        }""")
        box = page.locator(".trail.trees").bounding_box()
        page.touchscreen.tap(round(box['x']+.489*box['width']), round(box['y']+.633*box['height']))
        page.wait_for_selector('#moon-scene.on-bridge .planks',timeout=40000)
        assert page.locator('#moon-toy').is_hidden()
        page.evaluate("window.__zerefSetPeakBusy(true)")
        wait(page, 'planes.size>=5 && steps.size>=3', 400)
        if '--shots' in sys.argv:
            page.screenshot(path='moonbridge.png')
        assert not page.locator('#moon-scene canvas').count()
        page.evaluate("window.__zerefSetPeakBusy(false)")
        wait(page, "document.querySelector('#island-name').textContent==='Firefly Wood'", 600)
        wait(page, "window.__zerefMicroContinuityReceipt?.last?.virtualBody?.world?.place==='Firefly Wood'", 400)
        receipt = page.evaluate("({walkFrames:steps.size,deckPositions:planes.size,world:window.__zerefMicroContinuityReceipt.last.virtualBody.world.place})")
        page.click('#call-end')
        assert page.input_value('#msg') == 'Keep this draft'
        page.click('#call-open')
        wait(page, "document.querySelector('#island-name')?.textContent==='Firefly Wood'")
        page.click('#island-name')
        page.click('#moon-cross')
        wait(page, "document.querySelector('#island-name').textContent==='To Amethyst Grotto'")
        page.locator('#moon-scene').press('b')
        wait(page, "document.querySelector('#island-name').textContent==='Firefly Wood'", 550)
        page.click('#call-end')
        assert page.evaluate("performance.timeOrigin")==origin and not errors,errors
        assert not page.locator('.trail').count()
        print(json.dumps(dict(browser=browser.version, pixels=[390,844], deviceGiBHint=1, returned=True, restored=True, draft=True, refreshes=0, **receipt)))
        browser.close()


if __name__ == '__main__':
    try:
        run()
    finally:
        server.shutdown()
