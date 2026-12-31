// Optional local face geometry preview. Fixed Apache-2.0 SDK and model bytes.
// Assets are fetched before any frame is sent, with SHA256 and exact length.
// No raw frame goes to the network or storage. Face geometry is ESTIMATE only.
const NPM='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/';
const MODEL='https://huggingface.co/litert-community/MediaPipe-FaceLandmarker/resolve/cfb66f449dc5cb9f8dada3d52174d4cdae1c9ef1/face_landmarker.task';
export const FACE_ASSETS=Object.freeze([
 [NPM+'vision_bundle.mjs',137735,'40f4123dfcd75cfa58add046919cc6f52fde66f009ff582997c09ba54c6ba27c'],
 [NPM+'wasm/vision_wasm_nosimd_internal.js',204137,'927def7b465c51b86e4b3060f93646aca4e27121f4b8fc0483786e407ea9cf1f'],
 [NPM+'wasm/vision_wasm_nosimd_internal.wasm',9448638,'3821ea9b1f7fb8c549ef2a064ef5c85750bf375c545a49fd6eea0df44a95f1f4'],
 [MODEL,3758596,'64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'],
].map(Object.freeze));
export const FACE_BYTES=FACE_ASSETS.reduce((s,a)=>s+a[1],0);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const inRange=(x,a,b)=>finite(x)&&x>=a&&x<=b;
async function asset([url,length,sha],signal){
 const res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'force-cache'});
 if(!res.ok||!res.body)throw Error('asset unavailable');
 const reader=res.body.getReader(),bytes=new Uint8Array(length);let offset=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;
  if(offset+value.length>length){await reader.cancel();throw Error('asset too large');}bytes.set(value,offset);offset+=value.length;}}
 finally{reader.releaseLock();}
 if(offset!==length)throw Error('asset length');
 const got=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(got!==sha)throw Error('asset digest');
 return bytes.buffer;
}
export function faceMappingSupported(){
 return !!(globalThis.Worker&&globalThis.OffscreenCanvas&&globalThis.crypto?.subtle&&globalThis.ImageData);
}
export function createFaceMappingPreview({video,allowed,onChange=()=>{},onReleased=()=>{}}){
 let active=false,frame=null,canvas=null,ctx=null,controller=null,timer=null,deadline=null,
  nonce=null,buffers=null,inFlight=null,last=null,state='off',seq=0;
 const clearDeadline=()=>{if(deadline!==null){clearTimeout(deadline);deadline=null;}};
 const status=()=>{
  let summary=active&&allowed()&&!document.hidden&&last&&inRange(Date.now()-last.atMs,0,1500)?last:null;
  return {active,state,summary,label:summary?'ESTIMATE':'ABSENT',persisted:false,conditioning:false,networkPolicy:'isolated blob-only worker'};
 };
 const notify=()=>onChange(status());
 function stop(reason='off'){
  if(!active)return;active=false;clearDeadline();controller?.abort();controller=null;buffers=null;
  if(timer!==null){clearInterval(timer);timer=null;}
  window.removeEventListener('message',receive);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',pagehide);
  if(frame){try{frame.contentWindow.postMessage({kind:'stop',nonce},'*');}catch{}frame.remove();frame=null;}
  if(canvas){canvas.width=0;canvas.height=0;canvas=null;ctx=null;}
  inFlight=null;last=null;state=reason;onReleased();notify();
 }
 function hidden(){if(document.hidden)stop('stopped when hidden');}
 function pagehide(){stop('stopped on page exit');}
 function sample(){
  if(!active)return;if(!allowed()||document.hidden){stop('camera stopped');return;}
  if(inFlight)return;
  const v=video();
  if(!v||v.readyState<2||!v.videoWidth||!v.videoHeight){last=null;state='waiting for camera';notify();return;}
  const scale=Math.min(1,256/Math.max(v.videoWidth,v.videoHeight)),width=Math.round(v.videoWidth*scale),height=Math.round(v.videoHeight*scale);
  if(width<16||height<16)return;
  try{
   canvas.width=width;canvas.height=height;ctx.drawImage(v,0,0,width,height);
   const data=ctx.getImageData(0,0,width,height);ctx.clearRect(0,0,width,height);
   const id=++seq,atMs=Date.now();inFlight={id,atMs};
   frame.contentWindow.postMessage({kind:'frame',nonce,id,atMs,time:performance.now(),width,height,buffer:data.data.buffer},'*',[data.data.buffer]);
   deadline=setTimeout(()=>stop('face mapping unavailable: frame deadline'),2500);
  }catch{stop('face mapping unavailable: camera frame');}
 }
 function receive(e){
  if(!active||e.source!==frame?.contentWindow||e.origin!=='null'||!e.data||!allowed()||document.hidden)return;
  const d=e.data;
  if(d.kind==='frame-ready'&&buffers){
   let data=buffers;buffers=null;frame.contentWindow.postMessage({kind:'init',nonce,buffers:data},'*',data);return;
  }
  if(d.nonce!==nonce)return;
  if(d.kind==='error'){stop('face mapping unavailable: isolated detector');return;}
  if(d.kind==='ready'&&timer===null){clearDeadline();state='looking for a single face';timer=setInterval(sample,500);notify();sample();return;}
  if(!inFlight||d.id!==inFlight.id||!['summary','absent'].includes(d.kind))return;
  clearDeadline();const requested=inFlight;inFlight=null;
  if(d.kind==='summary'&&d.atMs===requested.atMs&&inRange(Date.now()-requested.atMs,0,1500)&&
     inRange(d.phaseRad,0,Math.PI/2)&&inRange(d.phaseUnit,0,1)&&
     (d.phaseRateRadS===null||inRange(d.phaseRateRadS,-Math.PI*5,Math.PI*5))&&
     (d.blinkScore===null||inRange(d.blinkScore,0,1))&&d.landmarkCount===478&&d.blendshapeCount===52){
    last={atMs:requested.atMs,label:'ESTIMATE',phaseRad:d.phaseRad,phaseUnit:d.phaseUnit,
      phaseRateRadS:d.phaseRateRadS,blinkScore:d.blinkScore,landmarkCount:478,blendshapeCount:52};
    state='fresh local geometry; shadow only';
  }else{last=null;state='no single fresh face / quality gate';}
  notify();
 }
 async function start(consent){
  if(active||consent!==true||!allowed()||document.hidden||!faceMappingSupported())return status();
  active=true;nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  controller=new AbortController();const session=nonce;state='checking 13.5 MB detector assets';notify();
  document.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',pagehide);
  deadline=setTimeout(()=>stop('face mapping unavailable: asset deadline'),90000);
  try{
   const data=[];for(const spec of FACE_ASSETS){data.push(await asset(spec,controller.signal));if(!active||nonce!==session||!allowed()){if(active&&nonce===session)stop('camera stopped');return status();}}
   const math=await fetch(new URL('./face-geometry.mjs',import.meta.url),{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
   if(!math.ok)throw Error('geometry unavailable');const mathBytes=await math.arrayBuffer();if(mathBytes.byteLength>8192)throw Error('geometry length');
   if(!active||nonce!==session||!allowed()||document.hidden){if(active&&nonce===session)stop('camera stopped');return status();}
   buffers=[...data,mathBytes];controller=null;clearDeadline();
   canvas=document.createElement('canvas');ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('canvas');
   frame=document.createElement('iframe');frame.hidden=true;frame.sandbox='allow-scripts';frame.title='Isolated local face mapping';
   frame.src=new URL('./face-sandbox.html?v=1',import.meta.url).href;window.addEventListener('message',receive);
   state='starting private face detector';document.body.append(frame);deadline=setTimeout(()=>stop('face mapping unavailable: detector deadline'),20000);notify();
  }catch{if(active&&nonce===session)stop('face mapping unavailable: asset or setup check');}
  return status();
 }
 return {start,stop,status};
}
