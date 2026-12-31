import os, sys, json, threading, functools, http.server
from playwright.sync_api import sync_playwright
from pathlib import Path


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


root = Path(os.getenv("WORLD_DOCS", Path(__file__).resolve().parents[1] / "docs"))
server = http.server.ThreadingHTTPServer(
    ("127.0.0.1", 0), functools.partial(Quiet, directory=str(root))
)
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/"


def wait(page, expr, n=180):
    for i in range(n):
        if page.evaluate(expr):
            return
        page.wait_for_timeout(50)
    raise RuntimeError(expr)


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(
            executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
        )
        for memory in [8, 1]:
            p = b.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
            p.set_default_timeout(8000)
            p.route("https://**/*", lambda r: r.abort())
            p.add_init_script(
                'Object.defineProperty(navigator,"deviceMemory",{get:()=>'
                + str(memory)
                + "})"
            )
            p.on("pageerror", lambda e: print(e, file=sys.stderr))
            p.goto(url)
            p.fill("#msg", "draft")
            c = p.context.new_cdp_session(p)
            heap = lambda: c.send("Runtime.getHeapUsage")["usedSize"]
            heaps = [heap()]
            p.click("#call-open")
            wait(p, "window.__zerefCallBody?.read()?.outcome.tick>4")
            p.evaluate(
                """() => {window.timings=[];window.mark=performance.now();let t=mark;function sample(now){if(now>t)timings.push(now-t);t=now;if(now-mark<5500)requestAnimationFrame(sample)}requestAnimationFrame(sample)}"""
            )
            p.touchscreen.tap(42, 247)
            wait(p, "window.__zerefCallBody.read()?.outcome.action==='look'")
            latency = p.evaluate("Math.round(performance.now()-mark)")
            for i in range(6):
                p.wait_for_timeout(940)
                heaps.append(heap())
            v = p.evaluate(
                """()=>{const a=timings.sort((a,b)=>a-b);return {intervalMedianMs:a[Math.floor(a.length*.5)],intervalP95Ms:a[Math.floor(a.length*.95)],samples:a.length,tick:window.__zerefCallBody.read().outcome.tick,mode:document.getElementById('moon-scene').dataset.renderer||'v1'}}"""
            )
            p.click("#call-end")
            assert p.input_value("#msg") == "draft"
            print(
                json.dumps(
                    dict(
                        deviceGiBHint=memory,
                        browser=b.version,
                        maxSampledJSHeapBytes=max(heaps),
                        tapMs=latency,
                        navigations=p.evaluate(
                            "performance.getEntriesByType('navigation').length"
                        ),
                        **v,
                    )
                ),
                flush=True,
            )
            p.close()
        b.close()
