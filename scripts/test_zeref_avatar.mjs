// Standalone contract: node scripts/test_zeref_avatar.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAvatarReceipt, spritePose } from '../docs/zeref-avatar.mjs';
const nowMs=Date.parse('2026-12-29T22:17:20.000Z');
const head='a'.repeat(64), sha='b'.repeat(64);
const v54=Array(54).fill(.3), v62=Array(62).fill(.2);
const block=(n,limit)=>({mask:Array(n).fill(true),applied:true,age_seconds:10,stale_after_s:limit});
const meta={schema:'zeref-onyxx-live-meta/v1',tick:2200,chain_seq:2199,chain_head:head,
  generated_at_utc:new Date(nowMs-1000).toISOString(),her54:{energy_measured:.08,condition54_max_abs:.3},
  cond62:{schema:'beastbox-cond62/v1',width:62,vector62:v62,present_mask:Array(62).fill(true),
    vector_sha256:sha,blocks:{dyn12:block(12,900),her54_body:block(6,900),
      spark_state:block(12,480),spark_derivative:block(12,480),respark:block(12,480),step:block(8,900)}}};
const cycle={schema:'zeref-onyxx-layer-cycle/v1',chain_verified:true,tick:2200,chain_seq:2199,
  chain_head:head,generated_at_utc:meta.generated_at_utc,her54:{output_condition54:v54,
    output_condition54_sha256:sha,energy_measured:.08,entropy54:2.5},
  appetite:{mode:'heartbeat',novelty_slot7:{label:'CARRIED',value:.9,novelty:null}}};
const liveCard={fetched_at:new Date(nowMs-2000).toISOString(),
  heartbeat:{state:'CONNECTED',label:'SIMULATED per-second tick, deterministic',recorded_tick:2486,batch_age_seconds:10},
  diary:{label:'RECORDED (hash-chained)',tick:2486,mood:'curious',last_tick_at:new Date(nowMs-10000).toISOString()}};
const absent=buildAvatarReceipt({nowMs});
assert.equal(absent.status,'ABSENT');
assert.equal(absent.motion.periodS,null);
const pair=buildAvatarReceipt({meta,cycle,liveCard,nowMs});
assert.equal(pair.label,'DERIVED');
assert.equal(pair.status,'FRESH');
assert.equal(pair.sources.publicTick,2200);
assert.equal(pair.sources.stateWidth,54);
assert.ok(Math.abs(pair.sources.stateRms-.3)<1e-12);
assert.equal(pair.sources.cond62CurrentPublic,62);
assert.equal(pair.sources.sparkDerivativePresent,12);
assert.equal(pair.sources.heartbeatLabel,'SIMULATED');
assert.equal(pair.sources.diaryLabel,'RECORDED');
assert.equal(pair.sources.diaryMood,'curious');
assert.equal(pair.sources.appetiteMode,'heartbeat');
assert.equal(pair.sources.novelty,null); // no fabricated study event
assert.equal(pair.sources.protectedWarmth,null);
assert.equal(pair.motion.glowOpacity,0);
assert.ok(pair.motion.periodS>=3 && pair.motion.periodS<=8);
assert.ok(pair.motion.tailDeg>0);
assert.ok(pair.motion.blinkPeriodS>0);
assert.ok(pair.nextExpiryAtMs>nowMs);
assert.equal(buildAvatarReceipt({meta,cycle:{...cycle,chain_verified:false},nowMs}).status,'ABSENT');
assert.equal(buildAvatarReceipt({meta:{...meta,chain_head:'c'.repeat(64)},cycle,nowMs}).status,'ABSENT');
assert.equal(buildAvatarReceipt({meta:{...meta,tick:2199},cycle,nowMs}).status,'ABSENT');
assert.equal(buildAvatarReceipt({meta,cycle:{...cycle,her54:{...cycle.her54,output_condition54:Array(54).fill(Infinity)}},nowMs}).status,'ABSENT');
assert.equal(buildAvatarReceipt({meta,cycle,nowMs:nowMs-60000}).status,'STALE'); // future source not current
const sparkExpired=buildAvatarReceipt({meta,cycle,nowMs:nowMs+480001});
assert.equal(sparkExpired.status,'FRESH'); // HER54 remains fresh for 900 s
assert.equal(sparkExpired.sources.sparkDerivativePresent,0);
assert.equal(sparkExpired.motion.tailDeg,0);
assert.ok(sparkExpired.sources.cond62CurrentPublic<62);
const stale=buildAvatarReceipt({meta,cycle,liveCard,nowMs:nowMs+900001});
assert.equal(stale.status,'STALE');
assert.equal(stale.motion.periodS,null);
assert.equal(stale.motion.tailDeg,0);
assert.equal(stale.motion.blinkPeriodS,null);
assert.equal(stale.motion.glowOpacity,0);
const turn={atMs:nowMs,her54:{state:Array(54).fill(.6),tick:2},
  cond62:{presentMask:Array(62).fill(true),vector62:v62},
  hebbian:{growth:{applied:true,applied_delta_norm:.04},readback_verified:true,turn:4,sha256:sha},
  novelty:{score:.7,comparedAgainst:1}};
const local=buildAvatarReceipt({meta,cycle,turn,nowMs});
assert.equal(local.source,'local completed native Talk turn');
assert.equal(local.sources.localTick,2);
assert.ok(Math.abs(local.sources.stateRms-.6)<1e-12);
assert.equal(local.sources.energyUsed,null);
assert.equal(local.sources.cond62AtReceipt,62);
assert.equal(local.sources.novelty,.7);
assert.equal(local.sources.verifiedFastDelta,.04);
assert.ok(local.motion.glowOpacity>.12);
assert.ok(Object.values(local.sources).every(v=>v===null || ['string','number','boolean'].includes(typeof v))); // scalar-only receipt
assert.equal(buildAvatarReceipt({turn,nowMs:nowMs+120001}).status,'STALE');
const sparseState = [null,...Array(53).fill(.6)];
const sparseTurn = {...turn,her54:{state:sparseState,tick:3,observed:53}};
const sparse = buildAvatarReceipt({turn:sparseTurn,nowMs});
assert.equal(sparse.status,'FRESH');
assert.equal(sparse.sources.stateObservedCount,53);
assert.equal(sparse.sources.localStateObservedMask,'0'+'1'.repeat(53));
assert.ok(Math.abs(sparse.sources.stateRms - Math.sqrt(53*.36/54))<1e-12);
assert.equal(sparse.sources.verifiedFastDelta,.04);
assert.equal(buildAvatarReceipt({turn:{...sparseTurn,her54:{...sparseTurn.her54,observed:54}},nowMs}).status,'ABSENT');
assert.equal(buildAvatarReceipt({turn:{...sparseTurn,her54:{...sparseTurn.her54,state:Array(54).fill(null),observed:0}},nowMs}).status,'ABSENT');
assert.equal(buildAvatarReceipt({turn:sparseTurn,nowMs:nowMs+120001}).status,'STALE');

const unverified=buildAvatarReceipt({turn:{...turn,hebbian:{...turn.hebbian,readback_verified:false}},nowMs});
assert.equal(unverified.sources.verifiedFastDelta,null);
assert.equal(unverified.motion.glowOpacity,0);
const future=buildAvatarReceipt({turn:{...turn,atMs:nowMs+100000},nowMs});
assert.equal(future.status,'STALE');
const study={...cycle,appetite:{mode:'study',novelty_slot7:{label:'DERIVED',novelty:.8}}};
const studied=buildAvatarReceipt({meta,cycle:study,nowMs});
assert.equal(studied.sources.novelty,.8);
assert.equal(studied.sources.noveltySource,'public Appetite study novelty');
assert.equal(studied.motion.earPerkDeg,-8);
const badDiary={...liveCard,diary:{...liveCard.diary,label:'unknown'}};
assert.equal(buildAvatarReceipt({meta,cycle,liveCard:badDiary,nowMs}).sources.diaryMood,null);
const css=readFileSync(new URL('../docs/zeref-avatar.css',import.meta.url),'utf8');
assert.match(css,/prefers-reduced-motion:reduce/);
assert.match(css,/\.reduced-motion/);
assert.match(css,/data-za-status="FRESH"\]\[data-za-page-visible="1"\]\[data-za-visible="1"/);
assert.match(css,/za-stale-mark/);
const js=readFileSync(new URL('../docs/zeref-avatar.mjs',import.meta.url),'utf8');
assert.match(js,/IntersectionObserver/);
assert.match(js,/visibilitychange/);
assert.match(js,/Zeref\\b/);
assert.doesNotMatch(js,/\b(?:fetch|requestAnimationFrame|setInterval)\s*\(/);
assert.doesNotMatch(js,/Math\.random\s*\(/);
console.log('Zeref avatar: matched public receipts, stale cutoff, turn-only fast delta, scalar receipt, reduced motion and visibility contracts passed.');

const {atlasBlob,atlasMeta}=await import('../docs/zeref-atlas/atlas.mjs');
const {createHash}=await import('node:crypto');
const bytes=Buffer.from(await atlasBlob().arrayBuffer());
assert.equal(bytes.length,atlasMeta.encoded_bytes);
assert.equal(createHash('sha256').update(bytes).digest('hex'),atlasMeta.encoded_sha256);
assert.equal(spritePose('STALE','thinking').column,6);
assert.equal(spritePose('FRESH','thinking').row,8);
assert.equal(spritePose('FRESH','typing').row,7);
assert.equal(spritePose('FRESH','speaking').frames,4);
for(let i=0;i<16;i++){const p=spritePose('FRESH','ready',i);assert.equal(p.row,9+Math.floor(i/8));assert.equal(p.column,i%8);assert.equal(p.frames,1)}
console.log('Original atlas byte hash, state and 16 gaze poses passed');
