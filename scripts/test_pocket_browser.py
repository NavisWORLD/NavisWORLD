"""Full Call navigation in isolated browser contexts using the lightweight renderer."""

import json, os
from bench_world_v2 import server, url, wait
from playwright.sync_api import sync_playwright


def exercise():
    with sync_playwright() as driver:
        browser = driver.chromium.launch(
            executable_path=os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
        )

        def new_page():
            page = browser.new_page(
                viewport=dict(width=390, height=844), has_touch=True
            )
            page.route("https://**/*", lambda r: r.abort())
            page.add_init_script(
                "Object.defineProperty(navigator,'deviceMemory',{get:()=>1})"
            )
            page.goto(url)
            return page

        page = new_page()
        origin = page.evaluate("performance.timeOrigin")
        page.fill("#msg", "Separate Talk draft")
        page.click("#call-open")
        page.click("#island-name")
        assert page.locator("#destinations button").last.is_disabled()
        page.locator("#destinations button").nth(2).click()
        wait(
            page,
            "window.__zerefCallBody?.read()?.outcome.world?.to==='Amethyst Grotto'",
        )
        wait(
            page,
            "window.__zerefCallBody?.read()?.outcome.world?.place==='Amethyst Grotto'",
        )
        wait(
            page,
            "window.__zerefMicroContinuityReceipt?.last?.virtualBody?.world?.place==='Amethyst Grotto'",
        )
        page.click("#island-name")
        page.click("#drop-star")
        page.touchscreen.tap(100, 475)
        wait(
            page,
            "['approach','play'].includes(window.__zerefCallBody?.read()?.outcome.action)",
        )
        page.click("#call-end")
        assert page.input_value("#msg") == "Separate Talk draft"
        page.click("#call-open")
        wait(
            page,
            "window.__zerefCallBody?.read()?.outcome.world?.place==='Amethyst Grotto'",
        )
        assert not page.locator("#moon-scene canvas").count()
        page.click("#call-end")
        read = """async ()=>{const mem=await import('./zeref-brain/git-memory.mjs?v=pocket3');return mem.latestPocketVisit()}"""
        saved = page.evaluate(read)
        assert (
            saved["at"] == 2
            and saved["visited"] & 5 == 5
            and saved["toy"][2]["x"] < 0.5
        ), saved
        check = page.evaluate(
            """async()=>{const m=await import('./zeref-brain/git-memory.mjs?v=pocket3'); const events=await m.readMemoryEvents();const check=await m.verifyMemoryLedger(events);return {valid:check.valid,visits:events.filter(e=>e.type==='pocket_visit').length}}"""
        )
        assert check["valid"] and check["visits"] >= 2, check
        visitor = new_page()
        assert visitor.evaluate(read) is None
        visitor.close()
        # Use the actual deletion handler in a disposable context, with explicit fixture confirmation.
        page.click("#settings-open")
        page.click("#advanced-memory > summary")
        page.check("#local-private-delete-confirm")
        page.click("#local-private-delete")
        wait(
            page,
            "document.getElementById('local-private-delete-result').textContent.includes('deleted.')",
        )
        assert page.evaluate(read) is None
        assert page.evaluate("performance.timeOrigin") == origin
        print(
            json.dumps(
                dict(
                    browser=browser.version,
                    deviceGiBHint=1,
                    flight=True,
                    fold=True,
                    restore=True,
                    otherContextEmpty=True,
                    deleted=True,
                    draft=True,
                    refreshes=0,
                    **check
                )
            )
        )
        browser.close()


if __name__ == "__main__":
    try:
        exercise()
    finally:
        server.shutdown()
