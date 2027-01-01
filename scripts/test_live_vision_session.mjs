import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createLiveVisionSession,LIVE_INTERVAL_MS,LIVE_MAX_FRAMES} from '../docs/zeref-bio/live-vision-session.mjs';
const flush=()=>new Promise(r=>setImmediate(r));
test('explicit live consent, single start, bounded attempts, off clears ephemeral estimate',async()=>{
 let now=1000,allowed=true,posts=0,frames=0,seq=0;const timers=new Map();
 const setTimer=(f,delay)=>{const id=++seq;timers.set(id,{f,at:now+delay});return id;};
 const clearTimer=id=>timers.delete(id);
 const advance=async dt=>{now+=dt;for(const [id,e] of [...timers].sort((a,b)=>a[1].at-b[1].at)){if(e.at<=now&&timers.delete(id))e.f();}await flush();};
 const session=createLiveVisionSession({now:()=>now,setTimer,clearTimer,allowed:()=>allowed,capture:()=>{frames++;return 'synthetic-jpeg';},request:async({allowed:ok})=>{assert.ok(ok());posts++;return {description:'Synthetic rectangle'};}});
 const config={model:'fixture'},track={id:'fixture'};
 assert.equal(session.start({config,track,consented:false}),false);assert.equal(posts,0);
 assert.equal(session.start({config,track,consented:true}),true);await flush();assert.equal(posts,1);assert.equal(session.read().liveSession,true);
 assert.equal(session.start({config,track,consented:true}),false);
 await advance(LIVE_INTERVAL_MS-1);assert.equal(posts,1);
 await advance(1);assert.equal(posts,2);
 for(let i=2;i<LIVE_MAX_FRAMES;i++)await advance(LIVE_INTERVAL_MS);
 assert.equal(posts,LIVE_MAX_FRAMES);assert.equal(frames,LIVE_MAX_FRAMES);
 await advance(LIVE_INTERVAL_MS);assert.equal(session.state().active,false);assert.equal(session.read(),null);assert.equal(posts,LIVE_MAX_FRAMES);
 assert.equal(session.start({config,track,consented:true}),true);await flush();allowed=false;session.check();assert.equal(session.read(),null);assert.equal(session.state().active,false);
});
test('revoke in flight aborts and rejects late estimate',async()=>{
 let resolve,signal,allowed=true;
 const s=createLiveVisionSession({allowed:()=>allowed,capture:()=> 'fixture',request:o=>{signal=o.signal;return new Promise(r=>{resolve=r;});}});
 s.start({config:{},track:{},consented:true});assert.ok(signal);allowed=false;s.check();assert.equal(signal.aborted,true);resolve({description:'late'});await flush();assert.equal(s.read(),null);
});

test('freshness starts at capture, not a delayed teacher response',async()=>{
 let now=1000,resolve;
 const s=createLiveVisionSession({now:()=>now,allowed:()=>true,capture:()=> 'fixture',request:()=>new Promise(r=>{resolve=r;})});
 s.start({config:{},track:{},consented:true});now=18000;resolve({description:'delayed scene'});await flush();
 assert.equal(s.read().atMs,1000);assert.equal(s.read().receivedAtMs,18000);
 now=31001;assert.equal(s.read(),null);s.stop();
});
