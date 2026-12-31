// Browser port of Cory Davis's existing Beast Box vision-classifier.ts.
// Same EfficientNet-Lite0/ImageNet model and 0.32 score gate. The already
// validated Pages MediaPipe 0.10.21 SDK runs in an opaque, offline worker;
// no camera frame or classification goes to a remote teacher/cloud here.
const CDN='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/';
export const ENGINE='EfficientNet-Lite0/ImageNet (MediaPipe 0.10.21)';
export const VISION_ASSETS=Object.freeze([
 [CDN+'vision_bundle.mjs',137735,'40f4123dfcd75cfa58add046919cc6f52fde66f009ff582997c09ba54c6ba27c'],
 [CDN+'wasm/vision_wasm_nosimd_internal.js',204137,'927def7b465c51b86e4b3060f93646aca4e27121f4b8fc0483786e407ea9cf1f'],
 [CDN+'wasm/vision_wasm_nosimd_internal.wasm',9448638,'3821ea9b1f7fb8c549ef2a064ef5c85750bf375c545a49fd6eea0df44a95f1f4'],
 ['https://storage.googleapis.com/mediapipe-models/image_classifier/efficientnet_lite0/float32/1/efficientnet_lite0.tflite',18582189,'6c7ab0a6e5dcbf38a8c33b960996a55a3b4300b36a018c4545801de3a3c8bde0'],
].map(Object.freeze));
export const VISION_BYTES=VISION_ASSETS.reduce((n,a)=>n+a[1],0);
export const MAX_OBSERVATION_AGE_MS=15000;
export function checkedVisionPrediction(raw,now=Date.now()){
 if(!raw||typeof raw.label!=='string'||typeof raw.score!=='number'||!Number.isFinite(raw.score)||raw.score<.32||raw.score>1||
    !Number.isSafeInteger(raw.atMs)||now-raw.atMs<0||now-raw.atMs>MAX_OBSERVATION_AGE_MS)return null;
 const category=raw.label.trim().replace(/[^\p{L}\p{N} ,.'()/-]/gu,' ').slice(0,96).trim();
 return category?Object.freeze({schema:'cst-local-vision-estimate/v1',source:'camera_classifier',label:'ESTIMATE',category,confidence:Math.round(raw.score*1000)/1000,atMs:raw.atMs,engine:ENGINE}):null;
}
export function visionSupported(){return !!(globalThis.Worker&&globalThis.OffscreenCanvas&&globalThis.crypto?.subtle&&globalThis.ImageData);}
async function asset([url,length,sha],signal,fetchImpl){
 const res=await fetchImpl(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'force-cache'});
 if(!res.ok||!res.body)throw Error('classifier asset unavailable');
 const reader=res.body.getReader(),bytes=new Uint8Array(length);let offset=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;
  if(offset+value.length>length){await reader.cancel();throw Error('asset too large');}bytes.set(value,offset);offset+=value.length;}}
 finally{reader.releaseLock();}
 if(offset!==length)throw Error('asset length');
 const got=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(got!==sha)throw Error('asset digest');
 return bytes.buffer;
}
// The production controller must acquire the exclusive device model lease
// before calling this. It owns camera permission and explicitly starts a scan.
// The DOM image source injection is used only by the public fixture.
export async function classifyOneFrame({source,allowed,consent,signal,fetchImpl=fetch,onState=()=>{}}={}){
 const valid=()=>consent===true&&typeof allowed==='function'&&allowed()&&!document.hidden&&!signal?.aborted;
 if(!visionSupported()||!valid())return null;
 const controller=new AbortController();
 const abort=()=>controller.abort(),hidden=()=>{if(document.hidden)abort();};
 signal?.addEventListener('abort',abort,{once:true});document.addEventListener('visibilitychange',hidden);
 let frame=null,canvas=null,receive=null,timer=null;
 const timerAll=setTimeout(abort,90000);
 try{
  const buffers=[];
  onState('Checking 28.4 MB of existing classifier assets');
  for(const spec of VISION_ASSETS){buffers.push(await asset(spec,controller.signal,fetchImpl));if(!valid())return null;}
  if(controller.signal.aborted||!valid())return null;
  const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  frame=document.createElement('iframe');frame.hidden=true;frame.sandbox='allow-scripts';frame.title='Isolated local object classification';
  frame.src=new URL('./vision-sandbox.html?v=1',import.meta.url).href;
  return await new Promise((resolve,reject)=>{
   let sentInit=false,sentFrame=false,atMs=0,done=false;
   const finish=(value,error)=>{if(done)return;done=true;controller.signal.removeEventListener('abort',cancel);if(error)reject(error);else resolve(value);};
   const cancel=()=>finish(null);controller.signal.addEventListener('abort',cancel,{once:true});
   timer=setTimeout(()=>finish(null,Error('classifier deadline')),20000);
   receive=e=>{
    if(e.source!==frame?.contentWindow||e.origin!=='null'||!e.data||done)return;
    if(!valid()||controller.signal.aborted){finish(null);return;}
    const d=e.data;
    if(d.kind==='frame-ready'&&!sentInit){sentInit=true;frame.contentWindow.postMessage({kind:'init',nonce,buffers},'*',buffers);return;}
    if(d.nonce!==nonce)return;
    if(d.kind==='error'){finish(null,Error('isolated classifier unavailable'));return;}
    if(d.kind==='ready'&&!sentFrame){
     try{
      const v=source(),w=v?.videoWidth||v?.naturalWidth||v?.width,h=v?.videoHeight||v?.naturalHeight||v?.height;
      if(!w||!h||('readyState' in v&&v.readyState<2)){finish(null);return;}
      const scale=Math.min(1,256/Math.max(w,h)),width=Math.round(w*scale),height=Math.round(h*scale);
      if(width<16||height<16){finish(null);return;}
      canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('canvas');
      ctx.drawImage(v,0,0,width,height);const data=ctx.getImageData(0,0,width,height);ctx.clearRect(0,0,width,height);
      atMs=Date.now();sentFrame=true;onState('Classifying one local frame');
      frame.contentWindow.postMessage({kind:'frame',nonce,width,height,atMs,buffer:data.data.buffer},'*',[data.data.buffer]);
     }catch{finish(null,Error('camera frame unavailable'));}return;
    }
    if(!sentFrame)return;
    if(d.kind==='absent'){finish(null);return;}
    if(d.kind==='prediction'&&d.atMs===atMs)finish(checkedVisionPrediction(d));
   };
   onState('Starting private classifier');window.addEventListener('message',receive);document.body.append(frame);
   if(controller.signal.aborted)finish(null);
  });
 }catch(e){if(controller.signal.aborted)return null;throw e;}
 finally{
  clearTimeout(timerAll);clearTimeout(timer);
  controller.abort();signal?.removeEventListener('abort',abort);document.removeEventListener('visibilitychange',hidden);
  if(receive)window.removeEventListener('message',receive);
  if(frame){try{frame.contentWindow.postMessage({kind:'stop'},'*');}catch{}frame.remove();}
  if(canvas){canvas.width=0;canvas.height=0;}
 }
}
