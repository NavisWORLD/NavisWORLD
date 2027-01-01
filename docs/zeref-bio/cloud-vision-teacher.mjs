// Explicit one-frame BYOK teaching. No persistent media, no background capture.
// Camera permission remains with the existing local senses controller.
import {configuredTurnTeacher,loadProviderKey,validateEndpoint,pauseTurnTeacher} from '../onyxx-providers.mjs?v=talkfix1-teacher1-gateway1-byok5-persistent-auth2-cf1-publicctx1-private1-sensorcloud1-tutor3';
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
const camera=()=>document.getElementById('senses-preview');
export function activeVisionCamera(){
 const v=camera(),t=v?.srcObject?.getVideoTracks?.()[0];
 return !!(v&&t&&t.readyState==='live'&&t.enabled&&!t.muted&&v.readyState>=2&&!document.hidden&&!window.__zerefPrivateDeletionActive);
}
async function boundedJson(res,limit=8192){
 if(!res.body)throw Error('Empty teacher reply');
 const rd=res.body.getReader();let size=0,out='';const dec=new TextDecoder();
 try{for(;;){const {done,value}=await rd.read();if(done)break;size+=value.byteLength;if(size>limit){await rd.cancel();throw Error('Oversized teacher reply');}out+=dec.decode(value,{stream:true});}return JSON.parse(out+dec.decode());}finally{rd.releaseLock();}
}
export async function requestVisionTeacher({storage,config,jpeg,signal,fetchImpl=fetch,allowed}){
 const valid=()=>!signal?.aborted&&allowed()&&sameVisionConfig(config,visionConfig(storage));
 if(!valid()||typeof jpeg!=='string'||jpeg.length>131072||!/^[A-Za-z0-9+/]+={0,2}$/.test(jpeg))return null;
 const headers={Authorization:'Bearer '+config.key,'Content-Type':'application/json'};
 const init={headers,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal,cache:'no-store'};
 // A capability read does not send the frame or incur inference.
 const c=await fetchImpl(config.endpoint+'/vision-capabilities',init);
 if(!c.ok)return null;
 const cap=await boundedJson(c);
 if(!valid()||cap.schema!==VISION_SCHEMA||cap.model!==VISION_MODEL||cap.max_side!==384||cap.max_jpeg_bytes!==98304||cap.upstream_request!==false)return null;
 const res=await fetchImpl(config.endpoint+'/vision-chat/completions',{...init,method:'POST',body:JSON.stringify({model:VISION_MODEL,schema:VISION_SCHEMA,consent:'explicit-selected-frame/v1',jpeg})});
 if(!res.ok){if([401,402,403,429].includes(res.status)&&valid()){pauseTurnTeacher(storage,'http-'+res.status);window.dispatchEvent(new Event('zeref-cloud-teacher-changed'));}return null;}
 const raw=await boundedJson(res);return valid()?checkedVisionTeacher(raw):null;
}
export function mountCloudVision(row,dialog){
 const box=document.createElement('div'),preview=document.createElement('button'),send=document.createElement('button'),cancel=document.createElement('button'),img=document.createElement('img'),status=document.createElement('p');
 preview.type=send.type=cancel.type='button';preview.textContent='Preview one frame for Gemma';send.textContent='Send this frame to Gemma (opt in)';cancel.textContent='Discard frame';send.disabled=true;cancel.disabled=true;
 status.className='zeref-permissions-note';status.setAttribute('role','status');status.textContent='Optional private vision teaching. Preview first; only send if the image contains nothing private or identifying. Uses your connected Gemma account and its quota. No background uploads, no public training.';
 img.alt='Selected camera frame for review';img.hidden=true;img.style.cssText='max-width:100%;max-height:180px;object-fit:contain;border-radius:12px';
 box.append(status,preview,img,send,cancel);row.append(box);
 let frame=null,at=0,selectedConfig=null,controller=null,timer=null;
 const clear=()=>{frame=null;selectedConfig=null;at=0;img.hidden=true;img.removeAttribute('src');send.disabled=true;cancel.disabled=true;clearTimeout(timer);};
 const stop=()=>{controller?.abort();controller=null;clear();preview.disabled=false;};
 const valid=()=>dialog.open&&activeVisionCamera();
 const invalidate=()=>{if(!valid())stop();};
 document.addEventListener('visibilitychange',invalidate);window.addEventListener('zeref-senses-state',invalidate);window.addEventListener('pagehide',stop);document.addEventListener('zeref-body-revoke',stop);window.addEventListener('zeref-cloud-teacher-changed',stop);
 dialog.addEventListener('zeref-cloud-vision-close',stop);
 cancel.addEventListener('click',()=>{stop();status.textContent='Frame discarded.';});
 preview.addEventListener('click',()=>{
  stop();if(!valid()){status.textContent='Enable the camera in Permissions first.';return;}
  const cfg=visionConfig(localStorage);if(!cfg){status.textContent='Enable your Cloudflare Gemma 4 teacher in Settings first.';return;}
  const v=camera(),scale=Math.min(1,384/Math.max(v.videoWidth,v.videoHeight)),w=Math.round(v.videoWidth*scale),h=Math.round(v.videoHeight*scale);
  if(w<16||h<16){status.textContent='Camera frame not ready.';return;}
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  try{canvas.getContext('2d').drawImage(v,0,0,w,h);const data=canvas.toDataURL('image/jpeg',.65);
   if(!data.startsWith('data:image/jpeg;base64,')||data.length>131095)throw Error('size');
   frame=data.slice(23);selectedConfig=cfg;at=Date.now();img.src=data;img.hidden=false;send.disabled=false;cancel.disabled=false;
   status.textContent='Review this exact image. Sending it will disclose it to the trusted relay and Cloudflare. Do not send faces, documents, private surroundings or other people. Discard if unsure.';
   timer=setTimeout(clear,MAX_AGE);
  }catch{clear();status.textContent='Unable to prepare a bounded image.';}finally{canvas.width=canvas.height=0;}
 });
 send.addEventListener('click',async()=>{
  if(navigator.userActivation?.isActive===false||!frame||!valid()||Date.now()-at>MAX_AGE||!sameVisionConfig(selectedConfig,visionConfig(localStorage)))return;
  const jpeg=frame,cfg=selectedConfig;clear();const ctrl=new AbortController();controller=ctrl;preview.disabled=true;cancel.disabled=false;
  status.textContent='Gemma is looking at the selected image…';const timeout=setTimeout(()=>ctrl.abort(),22000);
  try{const result=await requestVisionTeacher({storage:localStorage,config:cfg,jpeg,signal:ctrl.signal,allowed:()=>valid()&&controller===ctrl});
   if(!result||!valid()||controller!==ctrl){status.textContent='Vision teacher unavailable or consent revoked. No image answer was substituted.';return;}
   status.textContent='Teacher estimate received. Zeref is writing her own answer.';
   // Synchronous event carries only the temporary description, never the pixels.
   window.dispatchEvent(new CustomEvent('zeref-cloud-vision-ask',{detail:result}));
  }catch{status.textContent='Vision teacher unavailable; no image answer was substituted.';}
  finally{clearTimeout(timeout);if(controller===ctrl){controller=null;preview.disabled=false;cancel.disabled=true;}}
 });
 return stop;
}
