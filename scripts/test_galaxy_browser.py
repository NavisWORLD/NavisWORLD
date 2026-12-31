"""Phone-sized public shell contracts on the real three entry points.

No external networking, real microphone/camera, or model inference.
The explicit Call camera lifecycle uses Chromium fake-device fixtures only.
The cache test operates on synthetic files in the test browser only.
"""
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

root = Path(__file__).resolve().parents[1] / "docs"
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}/"
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
        ctx = browser.new_context(viewport={"width": 390, "height": 844},
                                  user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1")
        ctx.grant_permissions(["camera"], origin=base.rstrip("/"))
        ctx.route("https://**/*", lambda route: route.abort())
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        # The same IndexedDB shelf is read by Main and Onyxx, without writes.
        page.goto(base + "live-math.html#Create")
        page.wait_for_selector("#host-status")
        name = page.evaluate("active.name")
        page.goto(base + "index.html")
        page.wait_for_function("Boolean(window.__zerefOpenSection)")
        assert page.locator("#panel-talk").is_visible()
        page.wait_for_function('document.querySelector(".chat-top .za-shell")?.dataset.zaAtlas === "ready"')
        assert page.locator("#song, #play-song").count() == 0
        assert page.locator(".chat-top .za-sprite").is_visible()
        assert page.locator(".chat-top .za-shell").get_attribute("data-za-sprite-mode") is not None
        assert not page.locator("#status-chips").is_visible()
        assert page.locator("#status-chips button").count()==8
        assert page.locator("nav.habit-nav button").count()==5
        assert page.locator("#log").bounding_box()["height"] > 220
        assert page.locator("#msg").bounding_box()["y"] < 844
        voice = page.evaluate("""async()=>{
          const m=await import('./zeref-voice/preview.mjs');
          const a=await m.renderPreview(),b=await m.renderPreview(),c=await m.renderPreview('calm');
          const bytes=Uint8Array.from(atob(a),x=>x.charCodeAt(0)),v=new DataView(bytes.buffer);
          const other=new DataView(Uint8Array.from(atob(b),x=>x.charCodeAt(0)).buffer);
          let peak=0,delta=0,sum=0,energy=0;
          for(let i=44;i+1<bytes.length;i+=2){const x=v.getInt16(i,true),y=other.getInt16(i,true);peak=Math.max(peak,Math.abs(x));delta=Math.max(delta,Math.abs(x-y));sum+=(x-y)**2;energy+=x*x;}
          return {same:a===b,sameSpec:JSON.stringify(m.previewSpec())===JSON.stringify(m.previewSpec()),different:a!==c,peak,delta,relativeRms:Math.sqrt(sum/Math.max(1,energy)),rate:v.getUint32(24,true),receipt:m.VOICE_RECEIPT};
        }""")
        print("CST_VOICE_PREVIEW", voice, flush=True)
        # The seeded synthesis plan is exact. WebAudio's floating-point DSP is
        # browser-dependent: test repeat renders numerically, not encoded-string identity.
        assert voice["sameSpec"] and voice["different"] and 0 < voice["peak"] <= 32767 and voice["rate"] == 22050
        assert voice["relativeRms"] < .001 and voice["delta"] <= 32, voice
        assert not voice["receipt"]["rawRecordingUsed"] and not voice["receipt"]["currentSensorsUsed"]
        page.click("#habit-explore")
        page.click('#explore-sheet [data-open-section="growth"]')
        assert page.locator("#status-chips").is_visible()
        page.click("#habit-talk")
        page.click("#habit-permissions")
        page.wait_for_selector("#zeref-permissions-sheet[open]")
        page.keyboard.press("Escape")
        assert page.locator("#habit-permissions").evaluate("e=>e===document.activeElement")
        assert page.locator("#tab-models").count() == 0
        assert not page.locator("#grow-strip").is_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.evaluate("window.__sameDocument=42")
        page.fill("#msg", "Typing without reload")
        page.evaluate("document.getElementById('mouth-details').open=true")
        page.click("#mouth-teacher-settings")
        page.wait_for_selector("#settings-sheet[open]")
        assert page.locator("#settings-cloudflare-setup").is_visible()
        assert page.evaluate("location.hash") == "#teacher"
        assert page.evaluate("window.__sameDocument===42")
        page.click("#settings-close")
        assert page.input_value("#msg") == "Typing without reload"
        page.click('#call-open')
        assert page.locator("#call-screen").is_visible()
        page.click("#moon-settings")
        page.click('#moon-drawer [data-permissions-open]')
        page.wait_for_selector("#zeref-permissions-sheet[open]")
        page.keyboard.press("Escape")
        assert page.locator('#moon-drawer [data-permissions-open]').evaluate("e=>e===document.activeElement")
        page.click("#moon-settings")
        assert page.evaluate("window.__zerefFreshCallSight()") is None
        page.click("#call-camera")
        page.wait_for_function("() => window.__zerefFreshCallSight() !== null", timeout=15000)
        sight = page.evaluate("window.__zerefFreshCallSight()")
        assert sight["label"] == "MEASURED" and 0 <= sight["brightness"] <= 1 and 0 <= sight["hue"] <= 360
        assert all(-1 <= sight[key] <= 1 for key in ("motion", "gazeX", "gazeY"))
        page.click("#call-camera")
        assert page.evaluate("window.__zerefFreshCallSight()") is None
        page.click("#call-end")
        assert not page.locator("#call-screen").is_visible()
        assert page.input_value("#msg") == "Typing without reload"
        assert page.evaluate("window.__sameDocument===42")
        page.click('#habit-create')
        page.wait_for_selector("#main-beast-shelf a")
        assert not page.locator("#panel-settings").is_visible()
        assert page.locator("#create-continuant").is_visible()
        assert name in page.locator("#main-beast-shelf").inner_text()
        # Exact cache delete in real CacheStorage with disposable fixture keys.
        result = page.evaluate("""async ()=>{
            const {deleteHelperModelCache,HELPER_CACHE}=await import('./onyxx-model-cache.mjs');
            const c=await caches.open(HELPER_CACHE), pinned=await caches.open('zeref-test-pin');
            const a='https://huggingface.co/example/helper/resolve/main/model.onnx';
            const b='https://huggingface.co/example/helper-extra/resolve/main/model.onnx';
            await c.put(a,new Response('fixture')); await c.put(b,new Response('control'));
            await pinned.put(a,new Response('pinned control'));
            const r=await deleteHelperModelCache('example/helper');
            return {r,other:!!await c.match(b),pin:!!await pinned.match(a)};
        }""")
        assert result == {"r":{"matched":1,"deleted":1,"remaining":0},"other":True,"pin":True}, result
        # Actual consent is a saved choice read by model admission. Stop
        # goes through the real model controller, not only auxiliary work.
        page.click('#settings-open')
        page.wait_for_function("() => window.__zerefDeviceComputeWired === true")
        page.click("#device-compute-toggle")
        page.wait_for_function("() => JSON.parse(localStorage.getItem('zeref-device-compute-v1'))?.enabled === true")
        page.wait_for_function("() => document.querySelector('#device-compute-status').textContent.includes('policy budget')")
        assert "No model resident" in page.locator("#device-compute-status").inner_text()
        page.click("#device-compute-cancel")
        page.wait_for_function("() => document.querySelector('#device-compute-progress').textContent.includes('Model sessions released')")
        assert page.evaluate("window.__zerefDeviceRuntimeStatus().modelResident === false")
        assert page.evaluate("window.__sameDocument===42")
        page.click("#device-compute-toggle")
        page.wait_for_function("() => JSON.parse(localStorage.getItem('zeref-device-compute-v1'))?.enabled === false")
        page.goto(base + "onyxx-console.html")
        page.wait_for_function("document.body.classList.contains('galaxy-ready')")
        assert page.locator(".status-strip").is_visible()
        assert not page.locator("#onyxx-beast-shelf").is_visible()
        page.click('[data-cosmic-section="create"]')
        page.wait_for_selector("#onyxx-beast-shelf a")
        assert name in page.locator("#onyxx-beast-shelf").inner_text()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        print("Galaxy browser: phone-sized entry points, same-document typing/call, shared read-only local shelf, exact CacheStorage deletion PASS")
        browser.close()
finally:
    server.shutdown()
    server.server_close()
