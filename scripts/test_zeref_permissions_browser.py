"""Phone-sized Chromium integration fixture exercising actual permission control DOM.
Fake camera/mic devices are a test fixture, never physical phone measurements.
"""
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = b"""<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/zeref-permissions.css">
<button id="zeref-permissions-open" type="button">Permissions</button>
<button id="senses-eye">Her senses</button>
<div id="senses-panel" hidden>
<button id="sight-toggle" aria-pressed="false">Sight: off</button><button id="sound-toggle" aria-pressed="false">Sound: off</button>
<video id="senses-preview" muted playsinline hidden></video><p id="senses-status"></p><p id="senses-readout"></p><p id="senses-error" hidden></p>
</div>
<script type="module" src="/zeref-permissions.mjs"></script>
"""
class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/permissions-fixture":
            self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(FIXTURE))); self.end_headers(); self.wfile.write(FIXTURE); return
        super().do_GET()
    def log_message(self, *_):
        return

TRACK_REQUESTS = """
(() => {
  Object.defineProperty(window,"FaceDetector",{value:undefined,configurable:true}); // Safari-like fixture
  window.__permRequests = [];
  window.__permTracks = [];
  window.__permDelay = false;
  window.__lateStream = null;
  const native = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async constraints => {
    window.__permRequests.push(constraints.video ? 'camera' : 'microphone');
    // Chromium's fake-UI flag bypasses its normal prompt UI. Honor the real
    // isolated browser-context PermissionStatus in this fixture before making
    // a fake-device stream, so refusal never acquires a live track.
    const permission = await navigator.permissions.query({name:constraints.video ? 'camera' : 'microphone'});
    if (permission.state === 'denied') throw new DOMException('Denied by test browser context','NotAllowedError');
    const stream = await native(constraints);
    window.__permTracks.push(...stream.getTracks());
    if (window.__permDelay) {
      window.__lateStream = stream;
      return new Promise(resolve => { window.__releaseLate = () => resolve(stream); });
    }
    return stream;
  };
})();
"""

def check():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT / "docs")))
    thread = Thread(target=server.serve_forever, daemon=True); thread.start()
    origin = f"http://127.0.0.1:{server.server_port}"
    receipt = {"schema":"zeref-permissions-browser-test/v1", "environment":"Chromium phone-size; actual PermissionStatus transitions via CDP, fake-device streams and fixture honoring denied permission state; not physical iPhone", "cases": []}
    def case(name, **details):
        receipt["cases"].append({"case":name,**details})
    try:
        with sync_playwright() as pw:
            executable = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
            args = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--no-sandbox"]
            browser = pw.chromium.launch(headless=True, args=args, **({"executable_path":executable} if executable else {}))
            c = browser.new_context(viewport={"width":390,"height":844}, device_scale_factor=2, is_mobile=True, has_touch=True)
            c.add_init_script(TRACK_REQUESTS)
            page = c.new_page()
            c.clear_permissions()
            page.goto(origin+"/permissions-fixture")
            page.locator("#zeref-permissions-sheet").wait_for(state="attached")
            assert page.evaluate("window.__permRequests.length") == 0
            page.locator("#zeref-permissions-open").click()
            page.locator("#zeref-permissions-sheet").wait_for(state="visible")
            assert page.evaluate("window.__permRequests.length") == 0
            assert page.locator('[data-permission-action="face"]').is_disabled()
            assert page.locator('[data-permission-action="vision"]').is_disabled()
            assert page.locator('[data-permission-action="vision-ask"]').is_disabled()
            case("first load + open reads only", mediaRequests=0)
            camera = page.locator('[data-permission-action="camera"]')
            camera_label = page.locator('[data-permission="camera"] .zeref-permission-status')

            # Actual Chromium permission-state denial with fixture refusing the request. Set via browser CDP in the isolated
            # test context, never on a user's real device.
            cdp = c.new_cdp_session(page)
            target = cdp.send("Target.getTargetInfo")["targetInfo"]
            deny = {"permission":{"name":"camera"}, "setting":"denied","origin":origin}
            if target.get("browserContextId"): deny["browserContextId"] = target["browserContextId"]
            cdp.send("Browser.setPermission", deny)
            page.evaluate("window.dispatchEvent(new Event('focus'))")
            page.wait_for_function("document.querySelector('[data-permission=camera] .zeref-permission-status').textContent.includes('Denied')")
            camera.click()
            page.wait_for_function("window.__permRequests.length === 1")
            page.wait_for_function("document.querySelector('[data-permission=camera] .zeref-permission-status').textContent.includes('capture off')")
            assert page.evaluate("window.__permTracks.length") == 0
            assert "Denied" in camera_label.inner_text()
            case("deny camera", requests=1, liveTracks=0, status=camera_label.inner_text())

            # User changes permission in the browser. Focus refreshes display
            # without opening a request, then the explicit switch starts it.
            c.grant_permissions(["camera","microphone"], origin=origin)
            page.evaluate("window.dispatchEvent(new Event('focus'))")
            page.wait_for_function("document.querySelector('[data-permission=camera] .zeref-permission-status').textContent.includes('Granted')")
            assert page.evaluate("window.__permRequests.length") == 1
            camera.click()
            page.wait_for_function("window.__permTracks.some(t=>t.kind==='video'&&t.readyState==='live')")
            page.wait_for_function("window.__zerefOnyxx?.summary?.sight?.label === 'MEASURED'")
            assert page.locator('[data-permission-action="face"]').is_enabled()
            assert page.locator('[data-permission-action="vision"]').is_enabled()
            assert page.locator("iframe").count()==0
            case("re-ask granted camera", requests=2, sense="MEASURED fake-device fixture sample")
            bio=page.locator('[data-permission-action="bio"]')
            assert bio.is_enabled() and "fingertip" in bio.inner_text().lower()
            bio.click()
            page.wait_for_function("document.querySelector('[data-permission-action=bio]').textContent==='Stop bio preview'")
            assert page.evaluate("window.__permRequests.length")==2
            case("No FaceDetector: explicit fingertip preview starts without second media request", requests=2, physicalPulse=False)
            page.locator('[data-permission-action="microphone"]').click()
            page.wait_for_function("window.__permTracks.some(t=>t.kind==='audio'&&t.readyState==='live')")
            page.wait_for_function("window.__zerefOnyxx?.summary?.sound?.label === 'MEASURED'")
            case("grant microphone", requests=3)
            # Native Talk and Call use this same versioned HER54 host. The
            # isolated permission fixture does not load a model, but it
            # executes the actual host, recurrence and condition builder.
            sensed=page.evaluate("""async () => {
              const host=await import('/her54-runtime-host.mjs?v=units3-micro1-bio1-body1-sense1-private1-sourceage1-sensorcloud1-bodybio1');
              const rt=window.__onyxxPhysicsRuntime;
              await rt.prepareSenses();
              const first=rt.freshSensorPacket();
              if(!first.summary?.sight||!first.summary?.sound)throw Error('First opted-in pre-turn sensor read absent');
              await rt.prepareTurn('What do you see and hear?');
              const summary=rt.turnSenses(), receipt=rt.sensorReceipt();
              const state=rt.snapshot().state.map(x=>Number.isFinite(x)?x:0);
              const {assembleCondition62}=await import('/zeref-brain/conditioning.mjs');
              const condition=assembleCondition62({her54:state});
              host.microContinuityClock.pause();
              return {summary,receipt,body:condition.vector62.slice(12,18),width:condition.vector62.length};
            }""")
            assert sensed["summary"]["sight"]["label"]==sensed["summary"]["sound"]["label"]=="MEASURED"
            assert sensed["receipt"]["sight"]["source_time_verified"] and sensed["receipt"]["sound"]["source_time_verified"],sensed
            assert sensed["receipt"]["observation_mask_12_18"][0] and sensed["receipt"]["observation_mask_12_18"][5]
            assert sensed["width"]==62 and len(sensed["body"])==6
            case("fresh fake-device camera and microphone reach shared native HER54 condition input", sourceTimeVerified=True, conditionWidth=62, observed=sensed["receipt"]["observation_mask_12_18"])
            page.locator('[data-permission-action="microphone"]').click()
            page.wait_for_function("window.__permTracks.filter(t=>t.kind==='audio').every(t=>t.readyState==='ended')&&window.__zerefOnyxx?.summary?.sound===null")
            assert page.evaluate("window.__zerefOnyxx?.summary?.sight!==null")
            case("mic off stops track and only its channel", soundNull=True, sightRetained=True)

            # Permission revoked while capture is active; actual Chromium permission
            # change + focus refresh must stop track and clear both preview + numbers.
            cdp.send("Browser.setPermission", deny)
            page.evaluate("window.dispatchEvent(new Event('focus'))")
            page.wait_for_function("window.__permTracks.filter(t=>t.kind==='video').every(t=>t.readyState==='ended')&&window.__zerefOnyxx?.summary?.sight===null")
            assert page.locator("#senses-preview").evaluate("e=>e.srcObject===null")
            assert bio.is_disabled()
            assert page.locator('[data-permission-action="face"]').is_disabled()
            assert page.locator('[data-permission-action="vision"]').is_disabled()
            assert page.locator('[data-permission-action="vision-ask"]').is_disabled()
            assert "Stop bio preview" not in bio.inner_text()
            case("OS revoke camera", requests=3, liveVideoTracks=0, summaryNull=True, bioStopped=True)
            absent=page.evaluate("""async () => {
              const rt=window.__onyxxPhysicsRuntime;
              await rt.prepareTurn('What do you see and hear?');
              return {summary:rt.turnSenses(),mask:rt.sensorReceipt().observation_mask_12_18};
            }""")
            assert absent=={"summary":None,"mask":[False]*7},absent
            case("revoked camera and microphone removed from shared turn snapshot", observed=absent["mask"])

            c.grant_permissions(["camera","microphone"],origin=origin)
            page.evaluate("window.dispatchEvent(new Event('focus'))")
            page.wait_for_function("document.querySelector('[data-permission=camera] .zeref-permission-status').textContent.includes('Granted')")
            page.evaluate("window.__permDelay = true")
            camera.click()
            page.wait_for_function("!!window.__releaseLate")
            camera.click()  # cancel while a permission/media promise is pending
            page.evaluate("window.__releaseLate()")
            page.wait_for_function("window.__lateStream.getTracks().every(t=>t.readyState==='ended')")
            assert page.evaluate("window.__zerefOnyxx?.summary?.sight===null")
            case("late grant after cancel fails closed", requests=4, lateTrackStopped=True)
            page.evaluate("window.__permDelay = false")
            camera.click()
            page.wait_for_function("window.__zerefOnyxx?.summary?.sight?.label === 'MEASURED'")
            case("second explicit re-ask succeeds", requests=5)
            # Reload preserves choice, but no automatic capture or duplicate prompt.
            page.reload()
            page.locator("#zeref-permissions-sheet").wait_for(state="attached")
            page.locator("#zeref-permissions-open").click()
            assert page.evaluate("window.__permRequests.length") == 0
            assert page.evaluate("window.__zerefOnyxx?.summary?.sight===null")
            assert page.evaluate("JSON.parse(localStorage.getItem('beastbox.onyxx.v1')).sight===true")
            case("reload remembers choice, leaves capture off", requests=0, storedSightChoice=True)
            assert page.locator("#zeref-permissions-sheet").evaluate("e=>e.getBoundingClientRect().width<=innerWidth")
            screenshot = os.environ.get("ZEREF_PERMISSION_SCREENSHOT")
            if screenshot:
                page.screenshot(path=screenshot)
            page.locator('[data-close-permissions]').click()
            assert not page.locator("#zeref-permissions-sheet").is_visible()
            assert page.locator("#zeref-permissions-open").evaluate("e=>e===document.activeElement")
            case("phone-size sheet + close focus", width=390)
            browser.close()
    finally:
        server.shutdown(); server.server_close()
    print("ZEREF_PERMISSION_MATRIX="+json.dumps(receipt,sort_keys=True))

if __name__ == "__main__":
    check()
