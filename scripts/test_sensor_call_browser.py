"""Actual Call page local sensor routing in Chromium fake-device fixture."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
import json, os

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_): pass

def run():
    root=Path(__file__).resolve().parents[1]/'docs'
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root)))
    Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('PLAYWRIGHT_CHROMIUM_EXECUTABLE'),
                args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
            page=browser.new_page(viewport={'width':390,'height':844},has_touch=True)
            page.set_default_timeout(20000)
            # The actual page CSP disallows unsafe-eval used by
            # wait_for_function's string poller. Use Playwright's normal
            # evaluation call with a bounded poll, not a CSP bypass.
            def wait(expr):
                for _ in range(200):
                    if page.evaluate(expr): return
                    page.wait_for_timeout(50)
                raise AssertionError((expr,page.locator('#call-screen').inner_text()))
            page.route('https://**/*',lambda route: route.abort())
            page.add_init_script("""
              window.sensorTracks=[]; window.sensorRequests=0;
              const media=navigator.mediaDevices,get=media.getUserMedia.bind(media);
              media.getUserMedia=async opts=>{
                sensorRequests++;const stream=await get(opts);sensorTracks.push(...stream.getTracks());return stream;
              };
            """)
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            page.fill('#msg','retained draft')
            page.click('#call-open')
            wait('!!window.__zerefCallBody?.read() && !!window.__onyxxPhysicsRuntime')
            assert page.evaluate('sensorRequests')==0
            page.click('#call-camera')
            wait('!!window.__zerefFreshCallSight()')
            page.click('#moon-settings')
            page.check('#body-teach')
            page.click('#call-mic-numbers')
            wait('!!window.__zerefCall.freshAudioSummary()')
            seen=page.evaluate("""async () => {
              const rt=window.__onyxxPhysicsRuntime;
              await rt.prepareTurn('What do you see and hear?');
              const summary=rt.turnSenses(),receipt=rt.sensorReceipt();
              const {assembleServingMessages}=await import('/zeref-brain/core.mjs');
              const prompt=assembleServingMessages({text:'What do you see and hear?',history:[],evidence:{device:summary},countTokens:t=>Math.ceil(t.length/3)});
              return {receipt,grounding:prompt.groundingSources};
            }""")
            assert seen['receipt']['sight']['source']=='opted-in Call camera',seen
            assert seen['receipt']['sound']['source']=='opted-in Call mic window',seen
            assert seen['receipt']['sight']['source_time_verified'] and seen['receipt']['sound']['source_time_verified']
            assert 'MEASURED light' in seen['grounding'] and 'MEASURED sound' in seen['grounding'],seen
            page.uncheck('#body-teach')
            wait('sensorTracks.every(t=>t.readyState==="ended")&&!window.__zerefFreshCallSight()&&!window.__zerefCall.freshAudioSummary()')
            off=page.evaluate("""async () => {
              const rt=window.__onyxxPhysicsRuntime;
              await rt.prepareTurn('What do you see and hear?');
              return {summary:rt.turnSenses(),mask:rt.sensorReceipt().observation_mask_12_18};
            }""")
            assert off=={'summary':None,'mask':[False]*7},off
            page.click('#call-end')
            assert page.input_value('#msg')=='retained draft'
            assert page.evaluate("performance.getEntriesByType('navigation').length===1")
            browser.close()
            return {'environment':'Chromium 390x844 fake devices, actual Call controls and shared native prefill assembly; no physical iPhone or model speech proof','source':seen,'afterRevoke':off,'refreshes':0}
    finally:
        server.shutdown();server.server_close()
if __name__=='__main__':
    print(json.dumps(run(),sort_keys=True))
    from test_pocket_browser import exercise, server as pocket_server
    try:
        exercise()
        from test_living_trails import run as exercise_trails
        exercise_trails()
        from test_moonbridge_browser import run as exercise_bridge
        exercise_bridge()
        from test_starfall_browser import run as exercise_starfall
        exercise_starfall()
        from test_moonriver_browser import run as exercise_river
        exercise_river()
    finally:
        pocket_server.shutdown()
