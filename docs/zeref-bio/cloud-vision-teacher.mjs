// Explicit one-frame or bounded foreground session BYOK teaching. Never persist media.
// Camera permission remains with the existing local senses controller.
import {configuredTurnTeacher,loadProviderKey,validateEndpoint,pauseTurnTeacher} from '../onyxx-providers.mjs?v=talkfix1-teacher1-gateway1-byok5-persistent-auth2-cf1-publicctx1-private1-sensorcloud1-tutor4-clue1-intent1-pinwire1-activity1';
import {createLiveVisionSession,LIVE_INTERVAL_MS,LIVE_MAX_FRAMES} from './live-vision-session.mjs?v=2';
export const VISION_MODEL='@cf/google/gemma-4-26b-a4b-it';
export const VISION_SCHEMA='zeref-teacher-one-frame/v1';
export const VISION_QUESTION='What objects can you describe in this selected camera view?';
const MAX_AGE=30000;
export function visionConfig(storage){
 const s=configuredTurnTeacher(storage);
 if(s?.providerId!=='cloudflare-workers-ai'||s.model!==VISION_MODEL||validateEndpoint(s))return null;
 const key=loadProviderKey(storage,s.providerId,s.endpoint);
 return /^[A-Za-z0-9_-]{20,128}$/.test(key||'')?{...s,key}:null;
}
export function sameVisionConfig(a,b){return !!a&&!!b&&a.endpoint===b.endpoint&&a.model===b.model&&a.key===b.key;}
export function checkedVisionTeacher(raw,now=Date.now()){
 if(raw?.schema!==VISION_SCHEMA||raw.label!=='ESTIMATE'||raw.source!=='TEACHER_NOT_BEAST_VOICE'||raw.model!==VISION_MODEL||
 typeof raw.description!=='string'||!raw.description.trim()||raw.description.length>600||/[\u0000-\u001f]|https?:\/\/|\b(?:password|bearer token|api key)\b/i.test(raw.description))return null;
 return Object.freeze({schema:VISION_SCHEMA,label:'ESTIMATE',source:'TEACHER_NOT_BEAST_VOICE',model:VISION_MODEL,description:raw.description.trim(),atMs:now});
}
export function freshVisionTeacher(value,now=Date.now()){
 return !!value&&Number.isSafeInteger(value.atMs)&&now-value.atMs>=0&&now-value.atMs<=MAX_AGE&&!!checkedVisionTeacher(value,now);
}
const trackOf=v=>v?.srcObject?.getVideoTracks?.()[0];
function camera(){
 if(document.hidden||window.__zerefPrivateDeletionActive)return null;
 return ['senses-preview','call-preview'].map(id=>document.getElementById(id)).find(v=>{const t=trackOf(v);return v&&t&&t.readyState==='live'&&t.enabled&&!t.muted&&v.readyState>=2;})||null;
}
export function activeVisionCamera(){return !!camera();}
function captureFrame(v){
 if(!v)return null;const scale=Math.min(1,384/Math.max(v.videoWidth,v.videoHeight)),w=Math.round(v.videoWidth*scale),h=Math.round(v.videoHeight*scale);
 if(w<16||h<16)return null;const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 try{canvas.getContext('2d').drawImage(v,0,0,w,h);const data=canvas.toDataURL('image/jpeg',.65);
 return data.startsWith('data:image/jpeg;base64,')&&data.length<=131095?data:null;
 }finally{canvas.width=canvas.height=0;}
}
async function boundedJson(res,limit=8192){
 if(!res.body)throw Error('Empty teacher reply');
 const rd=res.body.getReader();let size=0,out='';const dec=new TextDecoder();
 try{for(;;){const {done,value}=await rd.read();if(done)break;size+=value.byteLength;if(size>limit){await rd.cancel();throw Error('Oversized teacher reply');}out+=dec.decode(value,{stream:true});}return JSON.parse(out+dec.decode());}finally{rd.releaseLock();}
}
export async function requestVisionTeacher({storage,config,jpeg,signal,fetchImpl=fetch,allowed,live=false}){
 const valid=()=>!signal?.aborted&&allowed()&&sameVisionConfig(config,visionConfig(storage));
 if(!valid()||typeof jpeg!=='string'||jpeg.length>131072||!/^[A-Za-z0-9+/]+={0,2}$/.test(jpeg))return null;
 const headers={Authorization:'Bearer '+config.key,'Content-Type':'application/json'};
 const init={headers,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal,cache:'no-store'};
 // A capability read does not send the frame or incur inference.
 const c=await fetchImpl(config.endpoint+(live?'/live-vision-capabilities':'/vision-capabilities'),init);
 if(!c.ok)return null;
 const cap=await boundedJson(c);
 if(!valid()||cap.schema!==VISION_SCHEMA||cap.model!==VISION_MODEL||cap.max_side!==384||cap.max_jpeg_bytes!==98304||cap.upstream_request!==false||(live&&(cap.consent!=='explicit-live-vision-session/v1'||cap.min_interval_ms!==LIVE_INTERVAL_MS||cap.max_frames!==LIVE_MAX_FRAMES)))return null;
 const res=await fetchImpl(config.endpoint+(live?'/live-vision-chat/completions':'/vision-chat/completions'),{...init,method:'POST',body:JSON.stringify({model:VISION_MODEL,schema:VISION_SCHEMA,consent:live?'explicit-live-vision-session/v1':'explicit-selected-frame/v1',jpeg})});
 if(!res.ok){if([401,402,403,429].includes(res.status)&&valid()){pauseTurnTeacher(storage,'http-'+res.status);window.dispatchEvent(new Event('zeref-cloud-teacher-changed'));}return null;}
 const raw=await boundedJson(res);return valid()?checkedVisionTeacher(raw):null;
}
export function mountCloudVision(row,dialog){
 const box=document.createElement('div'),preview=document.createElement('button'),send=document.createElement('button'),cancel=document.createElement('button'),img=document.createElement('img'),status=document.createElement('p');
 preview.type=send.type=cancel.type='button';preview.textContent='Preview one frame for Gemma';send.textContent='Send this frame to Gemma (opt in)';cancel.textContent='Discard frame';send.disabled=true;cancel.disabled=true;
 status.className='zeref-permissions-note';status.setAttribute('role','status');status.textContent='Optional private vision teaching. Preview first; only send if the image contains nothing private or identifying. Uses your connected Gemma account and its quota. No background uploads, no public training.';
 img.alt='Selected camera frame for review';img.hidden=true;img.style.cssText='max-width:100%;max-height:180px;object-fit:contain;border-radius:12px';
 box.append(status,preview,img,send,cancel);row.append(box);
 // This is a separate foreground session, never implied by camera permission or a manual image send.
 const liveLabel=document.createElement('label'),liveConsent=document.createElement('input'),liveButton=document.createElement('button'),liveStatus=document.createElement('p');
 liveConsent.type='checkbox';liveLabel.append(liveConsent,document.createTextNode(' I consent to automatic camera snapshots sent through the trusted relay to my selected Cloudflare Gemma teacher while this page is visible. Use only a scene everyone present agrees to share. Provider policies apply; Zeref keeps no raw audio, video or images.'));
 liveButton.type='button';liveButton.textContent='Start live vision (12 frames per session)';liveButton.disabled=true;
 liveStatus.className='zeref-permissions-note';liveStatus.setAttribute('role','status');liveStatus.textContent='Preview a frame before starting live vision. At most one image every 30 seconds, 12 attempts or six minutes. Provider quota applies; no raw image is saved or sent to public training.';
 box.append(liveLabel,liveButton,liveStatus);
 let indicator=null;
 const session=createLiveVisionSession({allowed:(cfg,t)=>sameVisionConfig(cfg,visionConfig(localStorage))&&trackOf(camera())===t,
   capture:t=>{const v=camera();if(trackOf(v)!==t)return null;return captureFrame(v)?.slice(23)||null;},
   request:opts=>requestVisionTeacher({storage:localStorage,...opts,live:true}),canSample:()=>!window.__zerefPeakBusy,
   onState:s=>{liveButton.textContent=s.active?'Stop live vision':'Start live vision (12 frames per session)';
     if(!s.active){liveConsent.checked=false;indicator?.remove();indicator=null;}
     liveButton.disabled=!s.active&&(!liveConsent.checked||!frame);
     liveStatus.textContent=s.active?'Live vision ON · '+s.attempts+'/'+s.maxFrames+' snapshots attempted · '+(s.fresh?'fresh estimate ready':'waiting for estimate'):'Live vision off · '+s.reason+'.';
     if(s.active&&!indicator){indicator=document.createElement('button');indicator.type='button';indicator.textContent='Live vision ON · Stop';indicator.setAttribute('aria-label','Stop sharing live camera snapshots with the cloud teacher');indicator.style.cssText='position:fixed;z-index:10000;right:8px;top:calc(env(safe-area-inset-top) + 6px);padding:5px 9px;font:600 12px system-ui;border-radius:20px;background:#16443d;color:#fff;border:2px solid #aaffdb';indicator.addEventListener('click',()=>session.stop());document.body.append(indicator);}
   }});
 liveConsent.addEventListener('change',()=>{if(!liveConsent.checked&&session.state().active)session.stop('consent revoked');liveButton.disabled=!session.state().active&&(!liveConsent.checked||!frame);});
 liveButton.addEventListener('click',()=>{if(session.state().active){session.stop();return;}if(navigator.userActivation?.isActive===false||!liveConsent.checked)return;const cfg=visionConfig(localStorage),v=camera();if(!cfg||!v||!frame||!sameVisionConfig(cfg,selectedConfig)||trackOf(v)!==previewTrack||Date.now()-at>MAX_AGE||!session.start({config:cfg,track:trackOf(v),consented:true})){liveStatus.textContent='Preview the active camera with your Cloudflare Gemma teacher first.';return;}clear();});
 const stopLive=()=>session.stop('consent or visibility ended');
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stopLive();});window.addEventListener('pagehide',stopLive);window.addEventListener('zeref-cloud-teacher-changed',stopLive);document.addEventListener('zeref-body-revoke',stopLive);window.addEventListener('zeref-senses-state',()=>session.check());
 window.__zerefLiveVisionState=()=>session.check();
 window.__zerefLiveVisionForTurn=async()=>({active:session.check().active,estimate:await session.waitFresh()});
 window.__zerefLiveVisionCurrent=()=>({active:session.check().active,estimate:session.read()});
 let frame=null,at=0,selectedConfig=null,previewTrack=null,controller=null,timer=null;
 const clear=()=>{frame=null;selectedConfig=null;previewTrack=null;at=0;img.hidden=true;img.removeAttribute('src');send.disabled=true;cancel.disabled=true;if(!session.state().active)liveButton.disabled=true;clearTimeout(timer);};
 const stop=()=>{controller?.abort();controller=null;clear();preview.disabled=false;};
 const valid=()=>dialog.open&&activeVisionCamera();
 const invalidate=()=>{if(!valid())stop();};
 document.addEventListener('visibilitychange',invalidate);window.addEventListener('zeref-senses-state',invalidate);window.addEventListener('pagehide',stop);document.addEventListener('zeref-body-revoke',stop);window.addEventListener('zeref-cloud-teacher-changed',stop);
 dialog.addEventListener('zeref-cloud-vision-close',stop);
 cancel.addEventListener('click',()=>{stop();status.textContent='Frame discarded.';});
 preview.addEventListener('click',()=>{
  stop();if(!valid()){status.textContent='Enable the camera in Permissions first.';return;}
  const cfg=visionConfig(localStorage);if(!cfg){status.textContent='Enable your Cloudflare Gemma 4 teacher in Settings first.';return;}
  try{const data=captureFrame(camera());
   if(!data)throw Error('size or frame not ready');
   frame=data.slice(23);selectedConfig=cfg;previewTrack=trackOf(camera());at=Date.now();img.src=data;img.hidden=false;send.disabled=false;cancel.disabled=false;if(!session.state().active)liveButton.disabled=!liveConsent.checked;
   status.textContent='Review this exact image. Sending it will disclose it to the trusted relay and Cloudflare. Do not send faces, documents, private surroundings or other people. Discard if unsure.';
   timer=setTimeout(clear,MAX_AGE);
  }catch{clear();status.textContent='Unable to prepare a bounded image.';}
 });
 send.addEventListener('click',async()=>{
  if(navigator.userActivation?.isActive===false||!frame||!valid()||Date.now()-at>MAX_AGE||!sameVisionConfig(selectedConfig,visionConfig(localStorage)))return;
  const jpeg=frame,cfg=selectedConfig,capturedAtMs=at;clear();const ctrl=new AbortController();controller=ctrl;preview.disabled=true;cancel.disabled=false;
  status.textContent='Gemma is looking at the selected image…';const timeout=setTimeout(()=>ctrl.abort(),22000);
  try{const result=await requestVisionTeacher({storage:localStorage,config:cfg,jpeg,signal:ctrl.signal,allowed:()=>valid()&&controller===ctrl});
   if(!result||!valid()||controller!==ctrl){status.textContent='Vision teacher unavailable or consent revoked. No image answer was substituted.';return;}
   status.textContent='Teacher estimate received. Zeref is writing her own answer.';
   // Synchronous event carries only the temporary description, never the pixels.
   window.dispatchEvent(new CustomEvent('zeref-cloud-vision-ask',{detail:Object.freeze({...result,atMs:capturedAtMs,receivedAtMs:Date.now()})}));
  }catch{status.textContent='Vision teacher unavailable; no image answer was substituted.';}
  finally{clearTimeout(timeout);if(controller===ctrl){controller=null;preview.disabled=false;cancel.disabled=true;}}
 });
 return stop;
}
