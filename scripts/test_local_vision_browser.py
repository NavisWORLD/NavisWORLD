"""Actual existing model, opaque iframe, no user camera/data or external inference.

Four public CC0 diagnostic photos, fixed digests. Includes failures unchanged.
Positive green apple and IMG Sofa were selected as smoke controls after an
offline CPU diagnostic, so this is not a held-out accuracy panel.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from hashlib import sha256
from urllib.request import Request, urlopen
from threading import Thread
import json
import shutil
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/"
ASSETS = [
    (CDN+"vision_bundle.mjs", 137735, "40f4123dfcd75cfa58add046919cc6f52fde66f009ff582997c09ba54c6ba27c"),
    (CDN+"wasm/vision_wasm_nosimd_internal.js", 204137, "927def7b465c51b86e4b3060f93646aca4e27121f4b8fc0483786e407ea9cf1f"),
    (CDN+"wasm/vision_wasm_nosimd_internal.wasm", 9448638, "3821ea9b1f7fb8c549ef2a064ef5c85750bf375c545a49fd6eea0df44a95f1f4"),
    ("https://storage.googleapis.com/mediapipe-models/image_classifier/efficientnet_lite0/float32/1/efficientnet_lite0.tflite", 18582189, "6c7ab0a6e5dcbf38a8c33b960996a55a3b4300b36a018c4545801de3a3c8bde0"),
]
COMMONS = "https://upload.wikimedia.org/wikipedia/commons/"
PHOTOS = [
    ("red_apple.jpg", COMMONS+"1/1f/Red_apple_on_white_background.jpg", 29402, "d4a7d9c025a0606b8ac1b79b3685b82e09990ea6c2a200932b479f95d7c8ff8f", "apple"),
    ("green_apple.jpg", COMMONS+"f/fa/Granny_Smith_apples_2017_A.jpg", 1317618, "d9f20ff03819374556a6f34d9cf8865c753393d42611a3e4555572c402516e6a", "apple"),
    ("sofa1.jpg", COMMONS+"d/da/Sofa_file_1434.jpg", 479596, "32ef85e045ff48d56192f5d713b9f5a8af171f02d3b4344da03e78ee40cf0713", "couch"),
    ("sofa2.jpg", COMMONS+"b/bf/IMG_Sofa.jpg", 2247726, "e35b9b0403ee4257e79d42a8754c6416575446213e6954317115e24adb618d86", "couch"),
]
FIXTURE = r"""<!doctype html><script type="module">
import {classifyOneFrame,checkedVisionPrediction} from './docs/zeref-bio/vision-classifier.mjs';
window.ready=true;
let active=false;
window.scan=async(file,mode='normal')=>{
 let image;
 if(file==='blank'){image=document.createElement('canvas');image.width=image.height=64;image.getContext('2d').fillRect(0,0,64,64);}
 else{image=new Image();image.src=file;await image.decode();}
 let requests=0,frameReads=0;const controller=new AbortController();active=true;
 const fetchImpl=async(u,o)=>{
   requests++;
   const res=await fetch('/'+u.split('/').at(-1),o);
   if(mode==='revoke'){active=false;controller.abort();}
   if(mode==='tamper'&&requests===1){
     const b=new Uint8Array(await res.arrayBuffer());b[0]^=1;return new Response(b);
   }
   return res;
 };
 const t=performance.now();let result=null,error=null;
 try{
   result=await classifyOneFrame({source:()=>{frameReads++;return image;},allowed:()=>active,consent:mode!=='denied',signal:controller.signal,fetchImpl});
 }catch(e){error=String(e.message);}
 active=false;
 return {result,error,elapsedMs:Math.round(performance.now()-t),requests,frameReads,iframes:document.querySelectorAll('iframe').length};
};
window.staleCheck=()=>checkedVisionPrediction({label:'studio couch',score:.9,atMs:Date.now()-16000})===null;
</script>"""

def download(url, dest, size, digest):
    with urlopen(Request(url, headers={"User-Agent": "NavisWORLD public engineering fixture/1.0"}), timeout=60) as response:
        value = response.read(size+1)
    assert len(value) == size and sha256(value).hexdigest() == digest, url
    dest.write_bytes(value)

def matches(result, truth):
    text = (result or {}).get("category", "").lower()
    return ("granny smith" in text or "apple" in text) if truth=="apple" else ("couch" in text or "sofa" in text or "day bed" in text)

with TemporaryDirectory() as folder:
    root=Path(folder)
    dest=root/"docs/zeref-bio"
    dest.mkdir(parents=True)
    for name in ("vision-classifier.mjs","vision-sandbox.html"):
        shutil.copyfile(ROOT/"docs/zeref-bio"/name,dest/name)
    for url,size,digest in ASSETS:
        download(url,root/url.rsplit("/",1)[1],size,digest)
    for name,url,size,digest,_ in PHOTOS:
        download(url,root/name,size,digest)
    (root/"fixture.html").write_text(FIXTURE)
    srv=ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=root))
    Thread(target=srv.serve_forever,daemon=True).start()
    origin=f"http://127.0.0.1:{srv.server_port}/"
    try:
        with sync_playwright() as p:
            with p.chromium.launch(headless=True) as browser:
                page=browser.new_page(viewport={"width":390,"height":844})
                external=[]
                def route(r):
                    if r.request.url.startswith(origin) or r.request.url.startswith("blob:"):
                        r.continue_()
                    else:
                        external.append(r.request.url)
                        r.abort()
                page.route("**/*",route)
                page.goto(origin+"fixture.html")
                page.wait_for_function("window.ready===true")
                denied=page.evaluate("()=>window.scan('blank','denied')")
                assert denied["result"] is None and denied["requests"]==0 and denied["frameReads"]==0,denied
                revoked=page.evaluate("()=>window.scan('blank','revoke')")
                assert revoked["result"] is None and revoked["frameReads"]==0 and revoked["iframes"]==0,revoked
                tamper=page.evaluate("()=>window.scan('blank','tamper')")
                assert tamper["result"] is None and tamper["error"]=="asset digest" and tamper["frameReads"]==0,tamper
                blank=page.evaluate("()=>window.scan('blank')")
                assert blank["error"] is None and blank["result"] is None and blank["frameReads"]==1 and blank["iframes"]==0,blank
                assert page.evaluate("window.staleCheck()")
                rows=[]
                for name,_,_,_,truth in PHOTOS:
                    row=page.evaluate("(p)=>window.scan(p)",name)
                    assert row["error"] is None and row["requests"]==4 and row["frameReads"]==1 and row["iframes"]==0,row
                    result=row["result"]
                    if result:
                        assert result["label"]=="ESTIMATE" and .32<=result["confidence"]<=1
                    rows.append({"fixture":name,"expected":truth,**row,"compatible":matches(result,truth)})
                out={"schema":"cst-local-vision-browser-shadow/v1","label":"PUBLIC PHOTO FIXTURES","rows":rows,"no_consent":denied,"revoked":revoked,"tamper":tamper,"blank":blank,"external_requests":external,"native_conditioning":False,"physical_iphone":False,"heldout_accuracy":False}
                print(json.dumps(out),flush=True)
                assert not external,external
                assert rows[1]["compatible"] and rows[3]["compatible"],out
    finally:
        srv.shutdown()
