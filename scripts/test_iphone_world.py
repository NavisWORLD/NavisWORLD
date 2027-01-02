"""WebKit iPhone profile. Simulated standalone flag and model budget events, real WebGL2."""

import os, json, sys
from playwright.sync_api import sync_playwright
from bench_world_v2 import url, server, wait


def check(pw, standalone, public):
    browser = pw.webkit.launch(
        executable_path=pw.webkit.executable_path,
        proxy=(
            dict(server=os.environ["HTTPS_PROXY"])
            if public and os.environ.get("HTTPS_PROXY")
            else None
        ),
    )
    p = browser.new_page(
        **{
            **pw.devices["iPhone 15 Pro"],
            "device_scale_factor": 3 if standalone else 1,
        },
        ignore_https_errors=public
    )
    p.set_default_timeout(90000)
    base = "https://navisworld.github.io/NavisWORLD/" if public else url
    errors = []
    models = []
    p.route(
        "http*://**/*",
        lambda r: (
            r.continue_()
            if r.request.url.startswith(base) and r.request.method == "GET"
            else r.abort()
        ),
    )
    p.on("pageerror", lambda ex: errors.append(str(ex)))
    p.on("request", lambda req: models.append(req.url) if ".glb" in req.url else None)
    p.on(
        "console",
        lambda msg: (
            print(msg.text[:250], flush=True)
            if msg.type in ["error", "warning"] and "Pocket" in msg.text
            else None
        ),
    )
    p.add_init_script(
        "Object.defineProperty(navigator,'standalone',{value:"
        + json.dumps(standalone)
        + "})"
    )
    p.goto(base, wait_until="domcontentloaded")
    origin = p.evaluate("performance.timeOrigin")
    p.fill("#msg", "Keep this draft")
    p.click("#call-open")
    p.wait_for_selector("#moon-actor .za-shell[data-za-atlas=ready]", state="attached")
    canvas = "[data-rig=portrait] canvas"

    def view():
        p.wait_for_selector(canvas)
        wait(p, "document.querySelector('#moon-scene canvas')?.dataset.frames>=3")
        assert p.locator("#moon-actor").is_visible()
        assert p.evaluate(
            """()=>{const s=document.querySelector("#moon-scene canvas");return +s.parentNode.dataset.pixels===s.width*s.height}"""
        )
        return p.eval_on_selector(
            "#moon-scene",
            's=>({...s.dataset,frames:s.querySelector("canvas").dataset.frames})',
        )

    label = ("public" if public else "local") + ("home" if standalone else "tab")
    out = view()
    print(label, browser.version, out, flush=True)
    if "--capture" in sys.argv:
        p.screenshot(path=label + "8.png", scale="css")
    p.evaluate("__zerefSetPeakBusy(true);__zerefSetModelResident(true,'brain')")
    assert p.locator("#moon-scene canvas").count() == 0
    p.click("#moon-settings")
    assert "inference" in p.inner_text("#world-reason")
    p.evaluate("__zerefSetPeakBusy(false)")
    resident = view()
    assert int(resident["pixels"]) <= 267000 and not models
    print("resident", resident, flush=True)
    if "--capture" in sys.argv:
        p.screenshot(path=label + "settings8.png", scale="css")
    p.click("#valley-toggle")
    assert p.locator("#moon-scene canvas").count() == 0
    p.click("#valley-toggle")
    p.click("#moon-settings")
    view()
    p.click("#island-name")
    p.locator("#destinations button").nth(1).click()
    wait(p, "window.__zerefCallBody?.read()?.outcome.world?.place==='Firefly Wood'")
    view()
    if "--capture" in sys.argv:
        p.screenshot(path=label + "wood8.png", scale="css")
    p.evaluate("window.dispatchEvent(new Event('memorypressure'))")
    assert not p.locator("#moon-scene canvas").count()
    p.click("#moon-settings")
    assert "Memory pressure" in p.inner_text("#world-reason")
    p.click("#call-end")
    assert (
        p.input_value("#msg") == "Keep this draft"
        and p.evaluate("performance.timeOrigin") == origin
    )
    assert not errors and not models, (errors, models)
    print(
        json.dumps(
            dict(
                profile="iPhone 15 Pro",
                webkit=browser.version,
                standaloneFlag=standalone,
                public=public,
                physical=False,
                backend=out["backend"],
                residentPixels=int(resident["pixels"]),
                route="Firefly Wood",
                glbRequests=len(models),
                peakReleased=True,
                restored=True,
                pressureReleased=True,
                draft=True,
                refreshes=0,
            )
        ),
        flush=True,
    )
    browser.close()


if __name__ == "__main__":
    try:
        with sync_playwright() as pw:
            for standalone in (True, False):
                check(pw, standalone, "--live" in sys.argv)
    finally:
        server.shutdown()
