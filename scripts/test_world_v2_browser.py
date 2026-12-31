"""Phone viewport and keyboard geometry fixtures. No live sensor input or generated text."""

import json
import os
from bench_world_v2 import server, url, wait
from playwright.sync_api import sync_playwright


def check():
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
        )
        page = browser.new_page(viewport=dict(width=390, height=844), has_touch=True)
        page.route("https://**/*", lambda r: r.abort())
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(9000)
        page.goto(url)
        origin = page.evaluate("performance.timeOrigin")
        wait(
            page,
            """!!window.__onyxxPhysicsRuntime && !!document.querySelector('.chat-top [data-za-atlas=ready]')""",
        )
        append = """()=>{let b=document.createElement('div'); b.className='msg him';
           b.innerHTML='<div class="meta">Fixture</div><div class="text">Test message</div>';
           document.querySelector('#log').append(b);b.scrollIntoView({block:'end'})}"""
        for _ in range(12):
            page.evaluate(append)
        perch = "[data-moon-perch]"
        page.wait_for_selector(perch)
        assert page.eval_on_selector(
            perch,
            """e=>{
          const r=e.getBoundingClientRect();
          return e.ariaHidden==='true' && getComputedStyle(e).pointerEvents==='none' &&
            Array.from(document.querySelectorAll('.msg,button,textarea,summary,input')).every(item=>{
              const b=item.getBoundingClientRect();
              return r.bottom<=b.top||r.top>=b.bottom||r.left>=b.right||r.right<=b.left;
            })
        }""",
        )
        page.eval_on_selector("#log", "e=>e.scrollTop=0")
        wait(page, '!document.querySelector("[data-moon-perch]")')
        page.click("#settings-open")
        page.locator("summary").filter(has_text="Advanced: Motion settings").click()
        page.click("#header-only")
        page.click("#settings-close")
        page.evaluate(append)
        page.wait_for_timeout(850)
        assert not page.locator(perch).count()
        page.fill("#msg", "untouched")
        page.click("#call-open")
        perspective = (
            "document.getElementById('moon-scene')?.dataset.renderer==='perspective'"
        )
        wait(page, perspective)
        assert page.evaluate(
            "Number(document.getElementById('moon-scene').dataset.pixels)<=622000"
        )
        page.click("#moon-settings")
        page.locator("#valley-pan").press("End")
        page.locator("#valley-zoom").press("End")
        page.click("#valley-rest")
        wait(page, "window.__zerefCallBody.read()?.outcome.action==='rest'")
        page.locator("#moon-scene").press("ArrowRight")
        wait(page, "window.__zerefCallBody.read()?.outcome.action==='look'")
        page.evaluate("window.__zerefSetPeakBusy(true)")
        assert not page.locator("#moon-scene canvas").count()
        page.evaluate("window.__zerefSetPeakBusy(false)")
        wait(page, perspective)
        page.fill("#call-draft", "keyboard draft")
        page.evaluate(
            """Object.defineProperty(visualViewport,'height',{value:465,configurable:true});
                         visualViewport.dispatchEvent(new Event('resize'))"""
        )
        for control in (
            "#call-send",
            "#call-draft",
            "#call-end",
            "#call-replay",
            "#call-camera",
            "#moon-settings",
        ):
            box = page.locator(control).bounding_box()
            assert box and 0 <= box["y"] <= 465 - box["height"] + 1, (control, box)
        page.evaluate(
            "delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'))"
        )
        page.click("#moon-settings")
        page.click("#valley-toggle")
        wait(page, "!document.querySelector('#moon-scene canvas')")
        page.click("#call-end")
        assert page.input_value("#msg") == "untouched"
        page.click("#call-open")
        wait(page, "!!window.__zerefCallBody?.read()")
        assert page.evaluate(
            "localStorage.getItem('zeref-world-flat-v2')==='1' && !document.querySelector('#moon-scene canvas')"
        )
        page.click("#moon-settings")
        page.click("#valley-toggle")
        wait(page, perspective)
        page.emulate_media(reduced_motion="reduce")
        wait(page, "!document.querySelector('#moon-scene canvas')")
        page.click("#call-end")
        assert page.evaluate("performance.timeOrigin") == origin
        assert not errors, errors
        print(
            json.dumps(
                dict(
                    browser=browser.version,
                    fixture="390x844, synthetic visual viewport 465px",
                    inputOverlap=0,
                    scrollReturn=True,
                    stationary=True,
                    bed=True,
                    arrow=True,
                    peakShed=True,
                    flatReopen=True,
                    reducedMotion=True,
                    refreshes=0,
                )
            )
        )
        browser.close()


if __name__ == "__main__":
    try:
        check()
    finally:
        server.shutdown()
