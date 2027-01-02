"""Call integration. Controlled Web Speech callbacks, never a device audio claim."""
import json, os, sys
from playwright.sync_api import sync_playwright
from bench_world_v2 import server, url, wait

def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE"))
        page = browser.new_page(viewport={"width":390,"height":844},has_touch=True)
        errors=[]
        page.on("pageerror", lambda e: (errors.append(str(e)),print(str(e))))
        page.route("https://**/*", lambda r:r.abort())
        page.add_init_script("""Object.defineProperty(navigator,'deviceMemory',{get:()=>1});
          Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[],addEventListener(){},cancel(){},speak(u){window.u=u}}});
          window.SpeechSynthesisUtterance=class {constructor(t){this.text=t}};""")
        page.goto(url)
        origin=page.evaluate('performance.timeOrigin')
        page.fill('#msg','Separate draft')
        page.click('#call-open')
        page.wait_for_selector('#moon-actor .za-shell[data-za-atlas=ready]')
        page.wait_for_selector('.trail.trees')
        page.evaluate("""window.dispatchEvent(new CustomEvent('zeref-reply',{detail:{callEpoch:1,primary:true,text:'Moon beam. A quiet meadow.'}}))""")
        wait(page,'!!window.u')
        assert not page.evaluate('__zerefSpeechPose().active')
        page.evaluate('u.onstart()')
        page.wait_for_selector('#moon-actor .za-sprite[data-voicing]')
        page.evaluate("""window.jaws=[];window.timer=setInterval(()=>jaws.push(__zerefSpeechPose().open),20);u.onboundary({charIndex:0})""")
        wait(page,'Math.max(...jaws)>.6&&Math.min(...jaws)<.2')
        page.wait_for_selector('[data-voicing=boundary]')
        if '--shots' in sys.argv:
            page.screenshot(path='speech.png')
        page.evaluate('clearInterval(timer);u.onpause()')
        assert page.evaluate('!__zerefSpeechPose().active&&!__zerefSpeechPose().open')
        page.evaluate('u.onresume();u.onend();u.onstart()')
        assert not page.evaluate('__zerefSpeechPose().active')
        page.wait_for_selector('#starfall',timeout=18000)
        if '--shots' in sys.argv:
            page.wait_for_timeout(900)
            page.screenshot(path='descent.png')
        page.wait_for_selector('#starfall:enabled:visible,#star-wisp:visible',timeout=14000)
        if page.locator('#starfall:enabled:visible').count():
            page.evaluate("document.querySelector('#starfall').click()")
        page.wait_for_selector('#star-wisp',timeout=22000)
        page.wait_for_selector('#star-bloom')
        if '--shots' in sys.argv:
            page.screenshot(path='wisp.png')
        page.click('#island-name')
        assert '1/5' in page.inner_text('#star-log')
        page.click('#moon-settings')
        page.click('#call-end')
        assert page.input_value('#msg')=='Separate draft'
        page.click('#call-open')
        page.wait_for_selector('#star-wisp',timeout=12000)
        page.click('#call-end')
        assert page.evaluate('performance.timeOrigin')==origin and not errors, errors
        print(json.dumps(dict(browser=browser.version, pixels=[390,844],deviceGiBHint=1,playback='synthetic events', aperture=page.evaluate('[Math.min(...jaws), Math.max(...jaws)]'),restored=True,refreshes=0)))
        browser.close()

if __name__ == '__main__':
    try:
        run()
    finally:
        server.shutdown()
