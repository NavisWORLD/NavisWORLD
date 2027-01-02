"""Actual Pages Settings and local IndexedDB notebook, synthetic corrections only."""
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
server=ThreadingHTTPServer(("127.0.0.1",0),partial(Quiet,directory=str(ROOT/"docs")))
Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}"
try:
    with sync_playwright() as p:
        executable=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
        browser=p.chromium.launch(headless=True,args=["--no-sandbox"],**({"executable_path":executable} if executable else {}))
        owner=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
        owner.route("**/*",lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
        page=owner.new_page();page.goto(origin+"/index.html",wait_until="domcontentloaded")
        page.locator("#settings-open").click();page.locator("#memory-garden").wait_for(state="attached")
        page.locator("#memory-garden summary").click()
        assert not page.locator("#garden-opt-in").is_checked()
        assert page.locator("#garden-private").is_hidden()
        source=page.evaluate("""async()=>{const m=await import('/zeref-brain/git-memory.mjs?v=memory1-garden1');
           const a=await m.appendMemoryEvent({type:'zeref_turn',content:{prompt:'A pear is a fruit',response:'native fixture words'}});
           const b=await m.appendMemoryEvent({type:'correction_lesson',content:{label:'TAUGHT',trainingStatus:'queued_training_pool',sourceTurnHash:a.hash,trigger:'pear',user:'What is a pear?',assistant:'a fruit'}});
           return b.hash;}""")
        page.locator('[data-garden-skill="reflect"]').click()
        expect(page.locator('#garden-status')).to_contain_text('Local reflect', timeout=15000)
        proof=page.evaluate("""async()=>{const m=await import('/zeref-brain/git-memory.mjs?v=memory1-garden1');const w=await m.readGardenWindow();const r=w.rows.findLast(x=>x.type==='memory_garden_skill');return {verified:w.verified,head:w.head,content:JSON.parse(r.content)};}""")
        assert proof["verified"] and source in proof["content"]["lessonHashes"]
        assert proof["content"]["publicTraining"] is False and proof["content"]["weightsChanged"] is False
        page.locator("#garden-open-private").click();page.locator("#garden-private").wait_for(state="visible")
        page.locator("#garden-page").select_option("Lessons.md")
        assert "a fruit" in page.locator("#garden-text").inner_text()
        assert 'pin: ABSENT' not in page.locator("#garden-text").inner_text()
        with page.expect_download() as dl: page.locator("#garden-export").click()
        import zipfile
        with zipfile.ZipFile(dl.value.path()) as z:
            assert len(z.namelist())==7 and 'a fruit' in z.read('CST-Memory-Garden/Lessons.md').decode()
        page.locator("#garden-close").click();assert page.locator("#garden-private").is_hidden()
        guest=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
        guest.route("**/*",lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
        g=guest.new_page();g.goto(origin+"/index.html",wait_until="domcontentloaded");g.locator("#settings-open").click();g.locator("#memory-garden").wait_for(state="attached");g.locator("#memory-garden summary").click()
        assert g.locator("#garden-private").is_hidden()
        assert g.evaluate("""async(hash)=>{const m=await import('/zeref-brain/git-memory.mjs?v=memory1-garden1');return !(await m.readGardenWindow()).rows.some(r=>r.hash===hash)}""",source)
        # This separate synthetic ledger test exercises actual IndexedDB,
        # transactional rollback, source isolation and reload, not native inference.
        carried=page.evaluate("""async()=>{const m=await import('/zeref-brain/git-memory.mjs?v=memory1-garden1-retention1-autorecall1-lived1');const meta={source:'zeref_pinned_brain'},event={type:'zeref_turn',content:{prompt:'Fixture quartz',response:'Fixture mineral'},metadata:meta};const a=await m.appendMemoryEvent(event);const before=await m.latestLocalLivedExchange();await m.appendMemoryEvent({type:'guest_teacher_turn',content:{prompt:'fixture',response:'not native'},metadata:{source:'cloud_turn_teacher'}});let rejected=false;try{await m.appendMemoryEvent({...event,expectedPreviousHash:'0'.repeat(64)})}catch{rejected=true}const unchanged=(await m.latestLocalLivedExchange()).hash===before.hash;const b=await m.appendMemoryEvent({...event,content:{...event.content,livedExchange:{snapshot:{step:999}}}});const after=await m.latestLocalLivedExchange();const bundle=await m.exportGitMemoryBundle();return {a:a.hash,b:b.hash,rejected,unchanged,firstStep:before.lived.snapshot.step,step:after.lived.snapshot.step,linked:after.lived.previous===a.hash,bundle};}""")
        assert carried['rejected'] and carried['unchanged'] and carried['linked'] and carried['firstStep']==2 and carried['step']==4,carried
        page.reload(wait_until='domcontentloaded')
        assert page.evaluate("""async(hash)=>{const m=await import('/zeref-brain/git-memory.mjs?v=memory1-garden1-retention1-autorecall1-lived1');return (await m.latestLocalLivedExchange())?.hash===hash}""",carried['b'])
        assert g.evaluate("""async()=>{const m=await import('/zeref-brain/git-memory.mjs?v=memory1-garden1-retention1-autorecall1-lived1');return (await m.latestLocalLivedExchange())===null}""")
        # Explicit import into a disposable independent context proves the
        # existing verified bundle path restores the carried index.
        restored=browser.new_context();restored.route("**/*",lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
        rp=restored.new_page();rp.route(origin+"/lived-import-fixture",lambda r:r.fulfill(content_type="text/html",body="<html><title>Local import fixture</title></html>"));rp.goto(origin+"/lived-import-fixture")
        imported=rp.evaluate("""async(bundle)=>{const m=await import('/zeref-brain/git-memory.mjs?v=memory1-garden1-retention1-autorecall1-lived1');await m.importGitMemoryBundle(bundle);return await m.latestLocalLivedExchange()}""",carried['bundle'])
        assert imported['hash']==carried['b'] and imported['lived']['snapshot']['step']==4
        restored.close()
        print('LIVED_EXCHANGE_STORAGE_PROOF '+json.dumps({'actualIndexedDB':True,'rollback':True,'guestIsolated':True,'reload':True,'verifiedBundleRestore':True,'productionRouted':False,'nativeInference':False}))
        print("MEMORY_GARDEN_BROWSER "+json.dumps({"actualIndexedDB":True,"privateDefaultClosed":True,"savedLessonHash":source,"zipFiles":7,"guestIsolated":True,"nativeInference":False,"externalRequests":0}))
        browser.close()
finally: server.shutdown()
