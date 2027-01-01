// Foreground-only, explicitly consented live vision. One bounded frame per interval.
// The session and latest description are RAM-only. Never store or expose the key,
// JPEG, track, or private estimate through status.
export const LIVE_INTERVAL_MS=30000,LIVE_MAX_FRAMES=12,LIVE_DURATION_MS=360000;
export function createLiveVisionSession({now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout,
 allowed,capture,request,canSample=()=>true,onState=()=>{}}={}){
 let session=null,last=null,timer=null,flight=null,attempts=0,reason='off';
 const state=()=>({active:!!session,attempts,maxFrames:LIVE_MAX_FRAMES,
  remaining:Math.max(0,LIVE_MAX_FRAMES-attempts),reason,fresh:!!last&&now()-last.atMs>=0&&now()-last.atMs<=LIVE_INTERVAL_MS});
 const emit=()=>onState(state());
 const stop=(why='stopped')=>{clearTimer(timer);timer=null;flight?.controller.abort();flight=null;session=null;last=null;reason=why;emit();};
 const valid=s=>!!s&&session===s&&now()>=s.started&&now()<s.expires&&allowed(s.config,s.track);
 const schedule=(s,delay)=>{clearTimer(timer);if(valid(s))timer=setTimer(()=>void tick(s),Math.min(delay,Math.max(0,s.expires-now())));else if(session===s)stop('revoked or expired');};
 const tick=async s=>{
  if(!valid(s)){if(session===s)stop('revoked or expired');return;}
  if(attempts>=LIVE_MAX_FRAMES){stop('session limit reached');return;}
  if(!canSample()){schedule(s,1000);return;}
  const requestedAt=now();let jpeg;
  try{jpeg=capture(s.track);}catch{stop('camera frame unavailable');return;}
  if(!jpeg){stop('camera frame unavailable');return;}
  const controller=new AbortController();attempts++;reason='observing';emit();
  const expiry=setTimer(()=>controller.abort(),22000);
  const task=(async()=>{
   try{
    const value=await request({config:s.config,jpeg,signal:controller.signal,allowed:()=>valid(s)});
    if(!valid(s)||controller.signal.aborted){if(session===s)stop('revoked or expired');return null;}
    if(!value){stop('provider unavailable or quota reached');return null;}
    // Capture timestamp, not response timestamp, determines freshness.
    last=Object.freeze({...value,atMs:requestedAt,receivedAtMs:now(),liveSession:true});reason='observing';emit();return last;
   }catch{if(session===s)stop('provider unavailable');return null;}
   finally{jpeg=null;clearTimer(expiry);}
  })();
  flight={controller,task};await task;
  if(flight?.controller===controller)flight=null;
  if(valid(s))schedule(s,Math.max(0,LIVE_INTERVAL_MS-(now()-requestedAt)));
 };
 const start=({config,track,consented}={})=>{
  if(consented!==true||!config||!track||!allowed(config,track))return false;
  if(session)return false;
  attempts=0;last=null;reason='starting';const started=now();
  const s={config,track,started,expires:started+LIVE_DURATION_MS};session=s;emit();void tick(s);return true;
 };
 const read=()=>{if(session&&!valid(session))stop('revoked or expired');return session&&last&&now()-last.atMs>=0&&now()-last.atMs<=LIVE_INTERVAL_MS?last:null;};
 const waitFresh=async(timeout=8000)=>{
  const value=read();if(value||!flight)return value;
  const active=session;let wait;await Promise.race([flight.task,new Promise(resolve=>{wait=setTimer(resolve,timeout);})]);clearTimer(wait);return session===active?read():null;
 };
 return Object.freeze({start,stop,state,read,waitFresh,check:()=>{if(session&&!valid(session))stop('revoked or expired');return state();}});
}
