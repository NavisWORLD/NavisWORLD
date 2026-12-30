"""Real ONNX in mobile Chromium. This cannot measure iOS jetsam or prove Safari stability."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
from time import monotonic

from playwright.sync_api import expect, sync_playwright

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
        # The old Talk and Growth duplicate policy cards are compressed into
        # one canonical disclosure. Prove the actual route, its labels, and
        # that returning to Talk did not reload before model testing.
        page.evaluate("window.__policySameDocument = true")
        expect(page.locator("[data-growth-policy]")).to_have_count(1)
        assert not page.locator("[data-growth-policy]").is_visible()
        page.click("#habit-explore")
        page.click('#explore-sheet [data-open-section="growth"]')
        policy = page.locator("[data-growth-policy]")
        expect(policy).to_be_visible()
        assert page.locator("[data-growth-policy][open]").count() == 0
        assert "Wake authorization · ENABLED" in policy.text_content()
        assert "Misses trigger corrective education. Authorization does not certify behavior." in policy.text_content()
        policy.locator("summary").click()
        expect(policy.locator("a",has_text="Training reports")).to_be_visible()
        policy.locator("summary").click()
        page.click("#habit-talk")
        assert page.evaluate("window.__policySameDocument") is True
        navigations, crashes = [], []
        document_origin = page.evaluate("performance.timeOrigin")
        document_url = page.url.split("#")[0]
        page.on("framenavigated", lambda f: navigations.append(f.url) if f == page.main_frame else None)
        page.on("crash", lambda p: crashes.append(True))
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
        # A widened pin can exceed the ordinary physical-phone estimate.
        # Prove the real default safety refusal before opting this *desktop
        # Chromium fixture* into its explicit, larger host budget. Never
        # alter runtime budget constants or claim physical Safari success.
        plan = page.evaluate("""async () => {
          const m=await import('./model-preflight.mjs?v=profile2-chunks1');
          const man=await (await fetch('./zeref-brain/manifest.json')).json();
          return m.planModelPreflight({...await m.collectDeviceInputs(),isIOS:true,
              hostConsent:false,kind:'pinned',device:'wasm',
              modelBytes:man.onnx.bytes,cachedBytes:0,contextTokens:448});
        }""")
        if not plan["allowed"]:
            page.locator("#brain-go").click(timeout=30000)
            expect(page.locator("#brain-line")).to_contain_text("could not start at preflight",timeout=15000)
            expect(page.locator("#send")).to_be_disabled()
            assert "above this device budget" in page.locator("#brain-line").text_content()
            assert not navigations and not crashes
            page.click("#settings-open")
            expect(page.locator("#device-compute-toggle")).to_have_attribute("aria-pressed","false")
            page.click("#device-compute-toggle")
            expect(page.locator("#device-compute-toggle")).to_have_attribute("aria-pressed","true")
            page.click("#settings-close")
            # Settings uses hash routing. Verify same document and distinguish
            # those two intentional route events from a page reload; the
            # subsequent inference/release checks still expect zero navigation.
            assert page.evaluate("window.__policySameDocument") is True
            assert all(url.split("#")[0] == page.url.split("#")[0] for url in navigations), navigations
            print("MOBILE_CONSENT_HASH_ROUTES", json.dumps(navigations),flush=True)
            print("MOBILE_DEFAULT_REFUSED", json.dumps({"peak":plan["peakMB"],"budget":plan["budgetMB"],"fixtureExplicitHostConsent":True,"physicalDevice":False}),flush=True)
        for n in range(2):
            start = monotonic()
            page.locator("#brain-go").click(timeout=30000)
            try:
                expect(page.locator("#send")).to_be_enabled(timeout=120000)
            except AssertionError:
                print(page.locator("#brain-line").text_content())
                raise
            loaded = page.locator("#brain-line").text_content()
            assert "checked (sha256 " in loaded, loaded
            if n: assert "opened from the copy saved on this device" in loaded, loaded
            assert page.locator("#send").is_enabled(), loaded
            seconds = monotonic() - start
            page.locator("#msg").fill("My secret word is marigold." if not n else "What is our secret word?")
            page.locator("#send").click()
            expect(page.locator("#log details").nth(n)).to_be_attached(timeout=120000)
            expect(page.locator("#send")).to_be_enabled(timeout=30000)
            avatar = page.evaluate("window.__zerefAvatarReceipt")
            assert avatar["status"] == "FRESH" and avatar["source"] == "local completed native Talk turn", avatar
            observed = avatar["sources"]["stateObservedCount"]
            assert 0 < observed <= 54 and avatar["sources"]["localStateObservedMask"].count("1") == observed
            assert avatar["sources"]["verifiedFastDelta"] is not None
            print("MOBILE_ONNX", json.dumps({"iteration": n, "load_s": seconds, "receipt": loaded,
                  "nodes": page.locator("*").count(), "heap_bytes": page.evaluate("performance.memory?.usedJSHeapSize ?? null"),
                  "archive": stats, "avatar": avatar, "same_document_route_events": len(navigations), "refreshes": int(page.evaluate("performance.timeOrigin") != document_origin), "crashes": len(crashes)}))
            if n:
                page.evaluate("dispatchEvent(new Event('memorypressure'))")
            else:
                assert page.evaluate("window.__zerefUnloadBrain()")
            expect(page.locator("#send")).to_be_disabled(timeout=15000)
        page.wait_for_function("() => window.__zerefReadDeviceProfile().events.filter(e=>e.stage==='allocation_released').length >= 2")
        profile = page.evaluate("window.__zerefReadDeviceProfile()")
        assert profile["schema"] == "zeref-device-profile/v1"
        stages = [e["stage"] for e in profile["events"]]
        assert "preflight_allowed" in stages and "resident" in stages and "memory_pressure" in stages
        assert stages.count("allocation_released") >= 1
        assert len(profile["events"]) <= 24
        print("MOBILE_PROFILE", json.dumps(profile))
        # framenavigated fires for same-document hash changes too, sometimes
        # after the Settings close click returns. Neither event is a reload.
        # Check the original document identity and timing, zero actual reloads,
        # unchanged base URL, and no crashes across both inference cycles.
        assert page.evaluate("window.__policySameDocument") is True
        assert page.evaluate("performance.timeOrigin") == document_origin
        assert all(url.split("#")[0] == document_url for url in navigations), navigations
        assert profile["reloadCount"] == 0 and profile["bootCount"] == 1
        assert not crashes
        browser.close()
finally:
    server.shutdown()
