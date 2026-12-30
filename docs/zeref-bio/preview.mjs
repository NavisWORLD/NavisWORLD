// On-device optional bio preview. Phone/face pulse estimates are not medical
// measurements and never affect trained cond62, identity, or durable memory.
// Reuses the original Beast Box FacePulse and PPG analyzer verbatim.
import {FacePulse} from './face-pulse.mjs';
import {analysePpg,PPG_RULES} from './ppg.mjs';
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const BIO_CHANNELS=Object.freeze([
 ['heart_rate_bpm',30,220],['hrv_rmssd_ms',0,500],['respiration_rate_bpm',4,60],['skin_temperature_c',20,45],
 ['spo2_pct',70,100],['eda_microsiemens',0,100],['accelerometer_rms_g',0,20],['eeg_alpha_relative',0,1],
 ['eeg_beta_relative',0,1],['eeg_theta_relative',0,1],['eeg_delta_relative',0,1],['eeg_gamma_relative',0,1]
]);
export function bioPreviewVector(pulse,{consent=false,ageMs=null}={}){
 const valid=consent===true&&pulse?.label==='ESTIMATE'&&finite(pulse.bpm)&&pulse.bpm>=40&&pulse.bpm<=200&&finite(pulse.sqi)&&pulse.sqi>=.4&&pulse.sqi<=1&&finite(ageMs)&&ageMs>=0&&ageMs<=2500;
 const values=Array(12).fill(0),mask=Array(12).fill(false),labels=Array(12).fill('ABSENT');
 if(valid){values[0]=2*(pulse.bpm-30)/190-1;mask[0]=true;labels[0]='ESTIMATE';}
 return {schema:'zeref-private-bio-preview/v1',values,mask,labels,confidence:valid?pulse.sqi:null,ageMs:valid?ageMs:null,conditioning:false,persisted:false,source:'separate preview; not a trained cond62 channel'};
}
// CST upper/lower AU geometry (emotional_state_api.py, get_action_units).
// Do not infer deception, authenticity, mood, medical state or identity.
const U=[['browInnerUp'],['browOuterUpLeft','browOuterUpRight'],['browDownLeft','browDownRight'],['eyeWideLeft','eyeWideRight'],['cheekSquintLeft','cheekSquintRight'],['eyeSquintLeft','eyeSquintRight']];
const L=[['mouthSmileLeft','mouthSmileRight'],['mouthFrownLeft','mouthFrownRight'],['jawOpen'],['mouthStretchLeft','mouthStretchRight'],['mouthPressLeft','mouthPressRight']];
export function geometricPhase(blendshapes,{consent=false,ageMs=null,previous=null,atMs=null}={}){
 if(consent!==true||!finite(ageMs)||ageMs<0||ageMs>1500||!blendshapes||!finite(atMs))return null;
 const avg=keys=>keys.every(k=>finite(blendshapes[k])&&blendshapes[k]>=0&&blendshapes[k]<=1)?keys.reduce((s,k)=>s+blendshapes[k],0)/keys.length:null;
 const u=U.map(avg),l=L.map(avg);if([...u,...l].includes(null))return null;
 const upper=Math.hypot(...u),lower=Math.hypot(...l);if(upper+lower<.001)return null;
 const phase=Math.atan2(upper,lower),dt=previous&&finite(previous.atMs)?(atMs-previous.atMs)/1000:null;
 return {label:'ESTIMATE',meaning:'geometric blendshape ratio only',upper,lower,phaseRad:phase,phaseUnit:2*phase/Math.PI,atMs,
  phaseRateRadS:dt!==null&&dt>=.1&&dt<=1.5&&finite(previous.phaseRad)?clamp((phase-previous.phaseRad)/dt,-Math.PI*5,Math.PI*5):null};
}
// Existing live camera is supplied by the caller. No getUserMedia, upload,
// localStorage, identity template, raw capture file or new model.
// Fingertip sampling on an already consented camera. The 10 Hz timing is
// reflected in the analyzer, and red/green geometry must pass every frame.
// No automatic flashlight or new camera permission. A dark/flat/lost signal
// returns no estimate; this is not a clinical or face-detection result.
export function createFingertipPulse(){
 let t=[],v=[],g=[];
 const reset=()=>{t=[];v=[];g=[];};
 return {reset,push(at,red,green){
   if(![at,red,green].every(finite)||red<90||red>245||green<0||red-green<40){reset();return false;}
   if(t.length&&(at<=t.at(-1)||at-t.at(-1)>350))reset();
   t.push(at);v.push(red);g.push(green);
   if(t.length>360){t.shift();v.shift();g.shift();}
   return true;
 },estimate(){
   const result=analysePpg({t,v,g},{...PPG_RULES,fs_hz:10});
   return result.valid?{bpm:Math.round(result.bpm),sqi:result.sqi,beats:result.beats}:null;
 }};
}
export function createBioPreview({video,allowed,visible,makeDetector,makeCanvas,mode='face',onChange=()=>{},now=Date.now,setTimer=setInterval,clearTimer=clearInterval}={}){
 const fingertip=mode==='fingertip';
 let active=false,epoch=0,timer=null,detector=null,canvas=null,ctx=null,box=null,boxAt=null,detectAt=null,detecting=false,lastSample=null,lastEstimate=null,lastEvaluated=null,pulse=null,state='off';
 const status=()=>{const a=lastEstimate&&now()-lastEstimate.at;const estimate=active&&allowed()&&visible()&&a!==null&&finite(a)&&a>=0&&a<=2500?lastEstimate.value:null;
  return {active,state,mode:fingertip?'fingertip':'face',estimate,label:estimate?'ESTIMATE':'ABSENT',verifiedAgainstFingertip:false,quality:estimate?.sqi??null,vector:bioPreviewVector(estimate,{consent:active,ageMs:estimate?a:null})};};
 function reset(){box=null;boxAt=null;lastSample=null;lastEstimate=null;lastEvaluated=null;pulse?.reset();}
 function stop(){active=false;epoch++;if(timer!==null){clearTimer(timer);timer=null;}reset();detector=null;detecting=false;ctx=null;if(canvas){canvas.width=0;canvas.height=0;}canvas=null;pulse=null;detectAt=null;state='off';onChange();}
 function safeBox(b,v){
  if(!b||![b.x,b.y,b.width,b.height,v.videoWidth,v.videoHeight].every(finite)||b.width<30||b.height<30||b.x<0||b.y<0||b.x+b.width>v.videoWidth||b.y+b.height>v.videoHeight)return null;
  return {x:b.x,y:b.y,width:b.width,height:b.height};
 }
 function stable(a,b){return !a||(Math.abs(a.width-b.width)/a.width<=.15&&Math.abs(a.height-b.height)/a.height<=.15&&Math.hypot(a.x-b.x,a.y-b.y)/Math.max(a.width,a.height)<=.10);}
 async function sample(){
  if(!active)return;
  if(!allowed()||!visible()){stop();return;}
  const v=video(),t=now(),token=epoch;
  if(!v||v.readyState<2){reset();state='waiting for camera';onChange();return;}
  if(!fingertip&&(detectAt===null||t-detectAt>=1000)&&!detecting){
   detecting=true;detectAt=t;
   try{
    const faces=await detector.detect(v);if(token!==epoch||!active||!allowed()||!visible()){if(token===epoch)stop();return;}
    const next=faces?.length===1?safeBox(faces[0].boundingBox,v):null;
    if(!next){reset();state='no single fresh face';}
    else {if(!stable(box,next))reset();box=next;boxAt=now();}
   }catch{if(token===epoch){reset();state='face detector unavailable';}}
   finally{if(token===epoch)detecting=false;}
  }
  if(token!==epoch||!active||!allowed()||!visible())return;
  const ts=now();
  if(!fingertip&&(!box||boxAt===null||ts-boxAt<0||ts-boxAt>2000)){reset();return;}
  if(fingertip&&(!finite(v.videoWidth)||!finite(v.videoHeight)||v.videoWidth<32||v.videoHeight<32)){reset();return;}
  if(lastSample!==null&&(ts-lastSample<0||ts-lastSample>350)){pulse.reset();lastEstimate=null;}
  if(lastSample!==null&&ts-lastSample<75)return;
  try{
   // Forehead region within the detected rectangle, never full-frame guess.
   if(fingertip)ctx.drawImage(v,v.videoWidth*.25,v.videoHeight*.25,v.videoWidth*.5,v.videoHeight*.5,0,0,16,12);
   else ctx.drawImage(v,box.x+box.width*.32,box.y+box.height*.12,box.width*.36,box.height*.20,0,0,16,12);
   const data=ctx.getImageData(0,0,16,12).data;
   let r=0,g=0;for(let i=0;i<data.length;i+=4){r+=data[i];g+=data[i+1];}r/=data.length/4;g/=data.length/4;
   ctx.clearRect(0,0,16,12); // no raw frame retained between samples
   if(fingertip?!pulse.push(ts,r,g):(!finite(g)||g<40||g>245)){pulse.reset();lastSample=null;lastEstimate=null;state=fingertip?'No usable fingertip signal. Hold still in good light.':'signal quality unavailable';onChange();return;}
   if(!fingertip)pulse.push(ts,g);lastSample=ts;
   if(lastEvaluated===null||ts-lastEvaluated>=1000){
    lastEvaluated=ts;const p=pulse.estimate();lastEstimate=p?{at:ts,value:{...p,label:'ESTIMATE'}}:null;
    state=p?'estimate available, unvalidated':fingertip?'Hold fingertip steady for about 30 seconds':'waiting for quality gate';onChange();
   }
  }catch{pulse.reset();lastEstimate=null;state='signal quality unavailable';onChange();}
 }
 function start(consent){
  if(consent!==true||!allowed()||!visible()||active)return status();
  try{detector=fingertip?null:makeDetector();canvas=makeCanvas();canvas.width=16;canvas.height=12;ctx=canvas.getContext('2d',{willReadFrequently:true});if((!fingertip&&!detector?.detect)||!ctx)throw Error('unsupported');}
  catch{state='local camera sampling unavailable';onChange();return status();}
  active=true;epoch++;pulse=fingertip?createFingertipPulse():new FacePulse();state=fingertip?'Hold fingertip over the active camera in good light':'waiting for fresh face';timer=setTimer(()=>{void sample();},100);onChange();return status();
 }
 return {start,stop,status,sample};
}
