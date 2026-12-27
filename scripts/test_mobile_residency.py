"""Real ONNX in mobile Chromium. This cannot measure iOS jetsam or prove Safari stability."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
from time import monotonic

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1] / "docs"
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(root)))
Thread(target=server.serve_forever, daemon=True).start()
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(**pw.devices["iPhone 15 Pro"])
        # External feeds are unavailable for this local, offline device test.
        page.route("https://**/*", lambda route: route.fulfill(status=503, body=""))
        page.goto(f"http://127.0.0.1:{server.server_port}/index.html")
        navigations, crashes = [], []
        page.on("framenavigated", lambda f: navigations.append(f.url) if f == page.main_frame else None)
        page.on("crash", lambda p: crashes.append(True))
        page.wait_for_function("document.querySelectorAll('[data-growth-policy]').length===2")
        assert page.locator("[data-growth-policy][open]").count() == 0
        assert "Wake authorization · ENABLED" in page.locator("[data-growth-policy]").first.text_content()
        stats = page.evaluate("""async () => {
          const a = await import('./zeref-brain/token-infinity.mjs?v=fold2');
          const sessionKey = 'isolated-mobile-test';
          for(let n=0;n<60;n++) await a.appendTurn({sessionKey,tokenCount:25,messages:[
            {role:'user',content:n ? 'Weather '+n:'Remember this secret word: marigold.'},
            {role:'assistant',content:'Secret word: fake.'}]});
          const r=await a.readRecentMessages({sessionKey,query:'what was my word?',bounded:true,countTokens:s=>s.length});
          if(r.declaration.word!=='marigold'||r.stats.materializedPages>3||r.stats.droppedMessages||
             r.stats.messageCount!==120||!r.stats.foldedContinuity.accountingOk) throw Error('memory continuity');
          return r.stats;
        }""")
        for n in range(2):
            start = monotonic()
            page.locator("#brain-go").click(timeout=30000)
            page.wait_for_function("!document.querySelector('#send').disabled || /could not start/.test(document.querySelector('#brain-line').innerText)", timeout=120000)
            loaded = page.locator("#brain-line").inner_text()
            assert page.locator("#send").is_enabled(), loaded
            seconds = monotonic() - start
            page.locator("#msg").fill("My secret word is marigold." if not n else "What is our secret word?")
            page.locator("#send").click()
            page.wait_for_function("n=>document.querySelectorAll('#log details').length>n",arg=n,timeout=120000)
            page.wait_for_function("!window.__zerefPeakBusy",timeout=30000)
            print("MOBILE_ONNX", json.dumps({"iteration": n, "load_s": seconds, "receipt": loaded,
                  "nodes": page.locator("*").count(), "heap_bytes": page.evaluate("performance.memory?.usedJSHeapSize ?? null"),
                  "archive": stats, "refreshes": len(navigations), "crashes": len(crashes)}))
            if n:
                page.evaluate("dispatchEvent(new Event('memorypressure'))")
            else:
                assert page.evaluate("window.__zerefUnloadBrain()")
            page.wait_for_function("document.querySelector('#send').disabled")
        assert not navigations and not crashes
        browser.close()
finally:
    server.shutdown()
