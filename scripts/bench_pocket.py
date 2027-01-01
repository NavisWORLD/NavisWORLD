from bench_world_v2 import *
import time

gpu = "gpu" in sys.argv
phone = "phone" in sys.argv
wh = (390, 844) if phone else (1190, 740)
with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"]
        + (
            [
                "--enable-unsafe-webgpu",
                "--enable-features=Vulkan",
                "--use-vulkan=swiftshader",
            ]
            if gpu
            else []
        ),
    )
    p = b.new_page(viewport={"width": wh[0], "height": wh[1]}, has_touch=phone)
    p.route("https://**/*", lambda r: r.abort())
    p.set_default_timeout(120000)
    p.on("pageerror", lambda e: print("pageerror", e, flush=True))
    p.on(
        "console",
        lambda m: (
            print(m.type, m.text[:370], flush=True)
            if m.type in ["warning", "error"]
            and not m.text.startswith("Failed to load resource")
            else None
        ),
    )
    p.goto(url, wait_until="domcontentloaded")
    origin = p.evaluate("performance.timeOrigin")
    c = p.context.new_cdp_session(p)
    heap = lambda: c.send("Runtime.getHeapUsage")["usedSize"]
    p.click("#call-open")
    p.wait_for_selector("#moon-settings")
    p.click("#moon-settings")
    if p.locator("#full-rig").is_visible():
        p.click("#full-rig")
    else:
        p.click("#moon-settings")
    p.wait_for_selector("[data-rig] canvas")
    heaps = [heap()]
    p.evaluate(
        """()=>{const node=document.querySelector('[data-rig] canvas');window.stamps=[performance.now()];window.frameProbe=new MutationObserver(()=>stamps.push(performance.now()));frameProbe.observe(node,{attributes:true,attributeFilter:['data-frames']})}"""
    )
    p.evaluate(
        """()=>{window.times=[];let last=performance.now();function raf(n){times.push(n-last);last=n;if(times.length<100)requestAnimationFrame(raf)}requestAnimationFrame(raf)}"""
    )

    def snap(s):
        state = p.evaluate(
            "({obs:window.__zerefCallBody?.read()?.outcome,mode:document.getElementById('moon-scene')?.dataset})"
        )
        heaps.append(heap())
        p.screenshot(path=s + ".png", timeout=180000)

    snap("show" + sys.argv[1])
    p.click("#island-name")
    p.click("#body-home")
    wait(p, "window.__zerefCallBody.read()?.outcome.action==='wave'", 180)
    snap("wave" + sys.argv[1])

    if "test" in sys.argv:
        p.click("#island-name")
        p.locator("#destinations button").nth(2).click()
        wait(
            p,
            "window.__zerefCallBody.read()?.outcome.world?.place==='Amethyst Grotto'",
            550,
        )
        snap("cave" + sys.argv[1])
    backend = p.evaluate("document.getElementById('moon-scene').dataset.backend")
    timing = p.evaluate(
        """()=>{frameProbe.disconnect();return {ms:Math.round(performance.now()-stamps[0]),draws:stamps.length-1,callbackSamples:times.length}}"""
    )
    p.evaluate("window.__zerefSetPeakBusy(true)")
    assert p.locator("#moon-scene canvas").count() == 0
    p.click("#call-end")
    p.evaluate("window.__zerefSetPeakBusy(false)")
    assert origin == p.evaluate("performance.timeOrigin")
    print(
        json.dumps(
            dict(
                size=wh,
                browser=b.version,
                backend=backend,
                software=True,
                peakReleased=True,
                refreshes=0,
                maxSampledHeap=max(heaps),
                **timing
            )
        ),
        flush=True,
    )
    b.close()
