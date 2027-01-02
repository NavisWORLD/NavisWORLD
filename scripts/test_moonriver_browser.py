"""Isolated phone viewport. No remote requests, devices or native model load."""
import json
import os
import sys
from bench_world_v2 import server, url, wait
from playwright.sync_api import sync_playwright


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE"))
        page = browser.new_page(viewport={"width":390,"height":844},has_touch=True)
        page.route('https://**/*',lambda r:r.abort())
        errors = []
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("Object.defineProperty(navigator,'deviceMemory',{get:()=>1})")
        page.goto(url)
        origin = page.evaluate("performance.timeOrigin")
        page.fill("#msg","Stay here")
        page.click("#call-open")
        page.wait_for_selector(".river-lights .fry")
        page.wait_for_selector("#moon-actor .za-shell[data-za-atlas=ready]")
        page.evaluate("""()=>{
          const pool=document.querySelector('.river-lights');
          window.shoal={poses:new Set(),sparkles:new Set(),watched:false,rings:false};
          const fish=pool.querySelector('.fry'), glitter=pool.querySelector('.glint');
          new MutationObserver(()=>{
            if(shoal.poses.size<100)shoal.poses.add(fish.style.transform);
            if(shoal.sparkles.size<100)shoal.sparkles.add(glitter.style.transform);
            shoal.watched ||= !!window.__zerefCallBody?.read()?.outcome.world?.stream?.following;
            shoal.rings ||= !!pool.querySelector('.wake:not([hidden])');
          }).observe(pool,{subtree:true,attributes:true,attributeFilter:['style']});
        }""")
        page.click("#island-name")
        page.click("#river-guide")
        wait(page,"shoal.watched && shoal.poses.size>=6 && shoal.sparkles.size>=6",450)
        if '--shots' in sys.argv:
            page.screenshot(path='river.png')
        wait(page,"shoal.rings",550)
        assert page.locator(".river-lights .fry").count()==3
        assert page.locator(".river-lights .wake").count()==6
        assert not page.locator("#moon-scene canvas").count()
        page.emulate_media(reduced_motion="reduce")
        page.wait_for_selector(".river-lights",state="hidden")
        page.emulate_media(reduced_motion="no-preference")
        page.wait_for_selector(".river-lights .fry")
        result=page.evaluate("({poses:shoal.poses.size, glints:shoal.sparkles.size, rings:shoal.rings, following:shoal.watched})")
        page.click("#call-end")
        assert page.input_value("#msg")=="Stay here"
        assert page.evaluate("performance.timeOrigin")==origin
        assert not page.locator(".river-lights").count()
        assert not errors, errors
        print(json.dumps(dict(browser=browser.version,viewport=[390,844],deviceGiBHint=1,
                              reducedMotion=True,draft=True,refreshes=0,**result)))
        browser.close()


if __name__=='__main__':
    try:
        run()
    finally:
        server.shutdown()
