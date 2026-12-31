"""Actual pinned FaceLandmarker in an opaque iframe / blob-only worker.
Uses Google's public demonstration image solely as an inference fixture,
not training data. No user capture, identity, or physical iPhone test.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from functools import partial
import hashlib,json,os,time,urllib.request

ROOT=Path(__file__).resolve().parents[1]/"docs"
NPM="https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/"
ASSETS={
 NPM+"vision_bundle.mjs":(137735,"40f4123dfcd75cfa58add046919cc6f52fde66f009ff582997c09ba54c6ba27c"),
 NPM+"wasm/vision_wasm_nosimd_internal.js":(204137,"927def7b465c51b86e4b3060f93646aca4e27121f4b8fc0483786e407ea9cf1f"),
 NPM+"wasm/vision_wasm_nosimd_internal.wasm":(9448638,"3821ea9b1f7fb8c549ef2a064ef5c85750bf375c545a49fd6eea0df44a95f1f4"),
 "https://huggingface.co/litert-community/MediaPipe-FaceLandmarker/resolve/cfb66f449dc5cb9f8dada3d52174d4cdae1c9ef1/face_landmarker.task":(3758596,"64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff")
}
IMAGE="https://storage.googleapis.com/mediapipe-assets/business-person.png"
FIXTURE=b"""<!doctype html><meta charset=utf-8><button id="start">Start local face mapping</button><video id="senses-preview" muted playsinline></video><script type=module>
import {createFaceMappingPreview,FACE_BYTES} from './zeref-bio/face-landmark-runtime.mjs';
import {getLocalFaceStatus,setLocalFace} from './zeref-bio/face-mapping-controller.mjs';
const image=new Image();image.src='./face-fixture.png';await image.decode();
const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;const ctx=canvas.getContext('2d');
ctx.drawImage(image,0,0,256,256);
Object.defineProperties(canvas,{videoWidth:{value:256},videoHeight:{value:256},readyState:{value:4}});
let allowed=true;let released=0;let preview=createFaceMappingPreview({video:()=>canvas,allowed:()=>allowed,onReleased:()=>released++});
window.probe={preview,deny:()=>{allowed=false;},clear:()=>{ctx.fillStyle='black';ctx.fillRect(0,0,256,256);},status:()=>({...preview.status(),released}),FACE_BYTES};
let leases=0,releases=0;const video=document.getElementById('senses-preview');
window.__zerefModelResident=false;window.__zerefPeakBusy=false;
window.__zerefSetPeakBusy=on=>{window.__zerefPeakBusy=on;};
window.__zerefAcquireModelLease=async()=>{leases++;return true;};
window.__zerefClearModelPeak=()=>{releases++;};
window.prepareController=async()=>{
 const stream=canvas.captureStream(5);video.srcObject=stream;ctx.drawImage(image,0,0,256,256);
 setInterval(()=>ctx.drawImage(image,0,0,256,256),200);await video.play();
 document.getElementById('start').onclick=()=>{void setLocalFace(true);};
 window.controllerStatus=()=>({...getLocalFaceStatus(),leases,releases,peak:window.__zerefPeakBusy});
 window.revokeCamera=()=>{stream.getTracks().forEach(t=>t.stop());video.srcObject=null;window.dispatchEvent(new Event('zeref-senses-state'));};
};

</script>"""
def download(url,n,sha):
 cache=os.environ.get("ZEREF_FACE_FIXTURE_DIR")
 if cache:
  data=(Path(cache)/sha).read_bytes();assert len(data)==n and hashlib.sha256(data).hexdigest()==sha;return data
 last=None
 for delay in (0,2,5,10):
  if delay:time.sleep(delay)
  try:
   with urllib.request.urlopen(url,timeout=90) as f: data=f.read(n+1)
   assert len(data)==n and hashlib.sha256(data).hexdigest()==sha
   return data
  except OSError as e:last=e
 raise RuntimeError("Fixture download failed") from last
def main():
 planned={url:download(url,*spec) for url,spec in ASSETS.items()}
 image=download(IMAGE,1094717,"1f61cf0603cef77ffca4e24848ddf8290b5651d03b957e93b742c9ef963b5c11")
 class Handler(SimpleHTTPRequestHandler):
  def do_GET(self):
   data=FIXTURE if self.path=="/face-probe" else image if self.path=="/face-fixture.png" else None
   if data is None:return super().do_GET()
   self.send_response(200);self.send_header("Content-Type","text/html" if self.path=="/face-probe" else "image/png")
   self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
  def log_message(self,*_): pass
 server=ThreadingHTTPServer(("127.0.0.1",0),partial(Handler,directory=str(ROOT)))
 Thread(target=server.serve_forever,daemon=True).start()
 origin=f"http://127.0.0.1:{server.server_port}"
 external=[];downloads=[]
 try:
  with sync_playwright() as pw:
   exe=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
   b=pw.chromium.launch(args=["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"],**({"executable_path":exe} if exe else {}))
   p=b.new_page(**pw.devices["iPhone 15 Pro"])
   def intercept(route):
    url=route.request.url
    if url.startswith(origin):route.continue_()
    elif url in planned:
     downloads.append(url)
     route.fulfill(status=200,headers={"access-control-allow-origin":"*","content-type":"application/octet-stream"},body=planned[url])
    else:external.append(url);route.abort()
   p.route("**/*",intercept)
   p.goto(origin+"/face-probe")
   p.wait_for_function("window.probe!==undefined")
   assert p.evaluate("probe.preview.start(false).then(r=>r.active)") is False
   assert not downloads
   p.evaluate("probe.preview.start(true)")
   p.wait_for_function("probe.status().summary!==null",timeout=40000)
   r=p.evaluate("probe.status()")
   assert r["summary"]["landmarkCount"]==478 and r["summary"]["blendshapeCount"]==52
   assert r["label"]=="ESTIMATE" and not r["persisted"] and not r["conditioning"]
   assert len(downloads)==4 and not external
   assert p.locator("iframe").get_attribute("sandbox")=="allow-scripts"
   assert p.evaluate("localStorage.length===0 && sessionStorage.length===0")
   p.evaluate("probe.clear()")
   p.wait_for_function("probe.status().summary===null",timeout=5000)
   p.evaluate("probe.deny()")
   p.wait_for_function("!probe.status().active",timeout=5000)
   assert p.evaluate("probe.status().released")==1
   assert p.locator("iframe").count()==0 and len(downloads)==4 and not external
   p.evaluate("prepareController()")
   p.wait_for_function("controllerStatus().cameraActive")
   p.evaluate("window.__zerefModelResident=true")
   p.locator("#start").click()
   assert p.evaluate("controllerStatus().modelBusy") and p.evaluate("controllerStatus().leases")==0
   assert len(downloads)==4
   p.evaluate("window.__zerefModelResident=false")
   p.locator("#start").click()
   try:p.wait_for_function("controllerStatus().summary!==null",timeout=20000)
   except Exception:
    print("CONTROLLER_FAILURE",p.evaluate("controllerStatus()"),"downloads",len(downloads),"external",external,flush=True);raise
   assert p.evaluate("controllerStatus().peak") and p.evaluate("controllerStatus().leases")==1
   p.evaluate("revokeCamera()")
   p.wait_for_function("!controllerStatus().active && !controllerStatus().peak")
   assert p.evaluate("controllerStatus().releases")==1 and p.locator("iframe").count()==0
   assert len(downloads)==8 and not external
   print(json.dumps({"label":"ESTIMATE","fixture":"public demonstration image; actual native detector","detector":"MediaPipe 0.10.21","landmarks":478,"blendshapes":52,"phaseRad":r["summary"]["phaseRad"],"noConsentAssetRequests":0,"verifiedAssetDownloadsPerRun":4,"unexpectedNetwork":0,"modelLeaseGuard":True,"cameraRevokeReleasesSlot":True,"blankFrameNull":True,"revokedStops":True,"noPersistence":True,"conditioning":False,"physicalDevice":False}))
   b.close()
 finally:server.shutdown()
if __name__=="__main__":main()
