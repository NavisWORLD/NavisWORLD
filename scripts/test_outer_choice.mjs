import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {ACTIONS,chooseOuterAction,eligibilityUpdate,decayEnvelope,entropyProxy,turnFeatures,idleFeatures,consolidationGate} from '../docs/zeref-brain/outer-choice.mjs';
const hash=x=>createHash('sha256').update(String(x)).digest('hex');
function exactP(b,c){const n=b+c;if(!n)return 1;let term=2**(-n),sum=term;for(let i=1;i<=Math.min(b,c);i++){term*=((n-i+1)/i);sum+=term;}return Math.min(1,2*sum);}
const caps={sense:true,native:true,study:true,research:true,play:true,pendingLesson:true,grow:true};
const counts=Object.fromEntries(ACTIONS.map(a=>[a,0]));const rows=[];
for(let t=0;t<1000;t++){
 const h=hash('choice-heldout-fixture:'+t),rnd=i=>parseInt(h.slice(i*4,i*4+4),16)/65535;
 const values={novelty:rnd(0),predictionError:rnd(1),appetite:rnd(2),eligibility:rnd(3),resparkEntropy:rnd(4),interferenceRisk:rnd(5),topicContinuity:rnd(6),correction:t%17===0?1:0,sensorFreshness:1,sensorChange:rnd(7),bioConfidence:rnd(8),warmth:rnd(9),bond:rnd(10),invalidCandidate:t%9===0?1:0};
 const r=chooseOuterAction({mode:'idle',values,capabilities:caps,seed:h,source:{chainHash:h,tick:t}});
 assert.equal(r.executed,false);assert.equal(r.policy,'shadow');assert.equal(r.eligible.answer,false);assert.equal(r.eligible.ask_back,false);assert.ok(r.eligible[r.chosen]);assert.ok(Math.abs(Object.values(r.probabilities).reduce((a,b)=>a+b)-1)<1e-12);assert.ok(r.gate>=0&&r.gate<=1);
 assert.deepEqual(r,chooseOuterAction({mode:'idle',values,capabilities:caps,seed:h,source:{chainHash:h,tick:t}}));
 counts[r.chosen]++;rows.push({kind:'idle_fixture',...r});
}
for(const a of ['learn','study','research','reject','rest'])assert.ok(counts[a]>0,a);
assert.ok(Math.max(...Object.values(counts))<800);
let learnB=0,learnC=0,senseB=0,senseC=0,learnDelta=0,senseDelta=0;
for(let i=0;i<256;i++){
 const seed=hash('choice-paired-fixture:'+i);
 const v={novelty:.4,predictionError:.4,appetite:.5,eligibility:.4,interferenceRisk:.25,topicContinuity:.5,sensorFreshness:1,sensorChange:.1};
 const c=chooseOuterAction({mode:'turn',values:{...v,correction:1},capabilities:caps,seed});
 const z=chooseOuterAction({mode:'turn',values:{...v,correction:0},capabilities:caps,seed});
 learnDelta+=c.probabilities.learn-z.probabilities.learn;
 if(c.chosen==='learn'&&z.chosen!=='learn')learnB++;if(c.chosen!=='learn'&&z.chosen==='learn')learnC++;
 const s=chooseOuterAction({mode:'idle',values:{...v,sensorChange:1},capabilities:caps,seed});
 const l=chooseOuterAction({mode:'idle',values:{...v,sensorChange:0},capabilities:caps,seed});
 const stale=chooseOuterAction({mode:'idle',values:{...v,sensorFreshness:null,sensorChange:null},capabilities:caps,seed});
 const sa=x=>['sense','attend'].includes(x.chosen);
 senseDelta+=s.probabilities.sense+s.probabilities.attend-l.probabilities.sense-l.probabilities.attend;
 if(sa(s)&&!sa(l))senseB++;if(!sa(s)&&sa(l))senseC++;
 assert.equal(stale.eligible.sense,false);assert.equal(stale.eligible.attend,false);
 rows.push({kind:'paired_fixture',i,corrected:c,not_corrected:z,fresh_change:s,fresh_still:l,stale});
}
const p1=exactP(learnB,learnC),p2=exactP(senseB,senseC);
assert.ok(learnDelta>0&&senseDelta>0&&p1<.01&&p2<.01);
const missing=chooseOuterAction({mode:'idle',values:{},capabilities:{},seed:hash('missing')});assert.equal(missing.chosen,'rest');assert.equal(missing.gate,null);assert.ok(Object.values(missing.mask).every(x=>x===false));
assert.equal(entropyProxy(Array(12).fill(0),Array(12).fill(false)),null);
assert.equal(entropyProxy(Array(12).fill(0),Array(12).fill(true)),1);
let e=0;for(let i=0;i<5120;i++)e=eligibilityUpdate(e,1,1);assert.ok(e<=10);assert.ok(Math.abs(e-10)<1e-12);
assert.ok(decayEnvelope(640)>.5&&decayEnvelope(5120)>0);
assert.equal(turnFeatures({device:{sight:{label:'SIMULATED',motion:1,motionObserved:true}}}).sensorFreshness,null);
assert.equal(idleFeatures({observation:{senses:null},source:{},stateDelta:0}).sensorFreshness,null);
const result={label:'SIMULATED',scope:'deterministic policy fixture only, not biological measurement or native language evaluation',counts,totalIdle:1000,paired:256,learn:{b:learnB,c:learnC,p:p1,meanProbabilityDelta:learnDelta/256},senseAttend:{b:senseB,c:senseC,p:p2,meanProbabilityDelta:senseDelta/256},decayEnvelope640:decayEnvelope(640),decayEnvelope5120:decayEnvelope(5120),retentionClaim:false};
console.log(JSON.stringify(result,null,2));
if(process.env.OUTER_CHOICE_EVIDENCE){fs.writeFileSync(process.env.OUTER_CHOICE_EVIDENCE,rows.map(x=>JSON.stringify(x)).join('\n')+'\n');fs.writeFileSync(process.env.OUTER_CHOICE_EVIDENCE+'.summary.json',JSON.stringify(result,null,2)+'\n');}
