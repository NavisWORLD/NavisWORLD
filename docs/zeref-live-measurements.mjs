// Read the same public backend receipt and shared cond62 builder as Talk.
// No model calls, sensor requests, or page reloads.
import {buildCond62,her54BodySummary,vectorSha256} from './zeref-brain/cond62.mjs';
const count=v=>Number.isSafeInteger(v)&&v>=0;
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const fmt=v=>count(v)?v.toLocaleString('en-US'):'unavailable';
const norm=v=>finite(v)?v.toPrecision(6):'unavailable';
const rateFmt=v=>finite(v)&&v>=0?v.toFixed(2):'unavailable';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>finite(x)&&Math.abs(x)<=1);
const mask=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>typeof x==='boolean');
const nTrue=m=>m.filter(Boolean).length;
const BASE='https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/';
const TARGET=11354112;
function rebuild(cycle,now){
  const age=(now-Date.parse(cycle?.generated_at_utc))/1000;
  if(!finite(age)||age<0||!vec(cycle?.cns?.roles?.dyn12,12)||!vec(cycle?.her54?.output_condition54,54))return null;
  return buildCond62({scope:'onyxx',nowMs:now,
    dyn12:{values:cycle.cns.roles.dyn12,age_s:age,source:'owner:onyxx_cns_dyn12',label:'DERIVED (Onyxx CNS dyn12, SIMULATED sensorium)'},
    her54Body:her54BodySummary(cycle.her54.output_condition54,{age_s:age,source:'owner:onyxx_her54_output_condition54_12_17'}),
    spark:cycle.spark_signal,
    step:{...cycle.step_signal,source:cycle.step_signal?.source||'onyxx_record_step_signal',generated_age_seconds:age}});
}
function vectorSummary(b){
  const m=b.presentMask,blocks=b.receipt.blocks;
  return {present:nTrue(m),spark:nTrue(m.slice(18,54)),step:nTrue(m.slice(54)),
    hash:b.receipt.vector_sha256,sparkAge:blocks.spark_state.age_seconds,
    runnerAge:blocks.step.runner_age_seconds};
}
export function readFreshness(measurement,cycle,now=Date.now()){
  if(!measurement?.vectors||!finite(now)||now<measurement.at)return null;
  const current=rebuild(cycle,now);
  return current?vectorSummary(current):null;
}
function scannerTiming(r){
  const t=r?.throughput;
  if(t?.schema!=='qc67-scan-timing/v1'||t.clock!=='time.perf_counter_ns'||!count(r.chunk_bits))return null;
  const positive=x=>finite(x)&&x>0;
  const calc=(amount,elapsed,claimed)=>positive(elapsed)&&finite(claimed)&&claimed>=0&&Math.abs(claimed-amount*1e9/elapsed)<=Math.max(1e-6,claimed*1e-6)?claimed:null;
  const scanner=calc(r.chunk_bits,t.scan_elapsed_ns,t.chunk_counts_per_second);
  const table=count(t.table_verified_bytes)?calc(t.table_verified_bytes,t.table_verify_elapsed_ns,t.table_verify_bytes_per_second):null;
  const shadow=calc(r.chunk_bits,t.shadow_ab_elapsed_ns,t.shadow_ab_chunk_counts_per_second);
  const ci=t.cycle_interval,seconds=(Date.parse(ci?.current_generated_at_utc)-Date.parse(ci?.previous_generated_at_utc))/1000;
  const publication=ci?.current_tick===r.tick&&count(ci?.previous_tick)&&ci.previous_tick<ci.current_tick&&ci.committed_chunk_bits===r.chunk_bits&&positive(seconds)&&positive(ci.elapsed_s)&&Math.abs(seconds-ci.elapsed_s)<.002&&finite(ci.counts_per_second)&&Math.abs(ci.counts_per_second-r.chunk_bits/ci.elapsed_s)<=Math.max(1e-6,ci.counts_per_second*1e-6)?ci.counts_per_second:null;
  return {scanner,table,shadow,publication};
}
// Rate is elapsed source-clock time between strictly advancing verified
// runner samples, not the browser poll frequency or native language tokens.
export function readRunnerMeasurement(meta,cycle,prior=null) {
  const a=meta?.step_signal,b=cycle?.step_signal,t=a?.counters?.runner_t,at=Date.parse(a?.runner_step_at),published=Date.parse(meta?.generated_at_utc),transport=a?.runner_transport;
  if(!count(t)||t===0||!finite(at)||!finite(published)||at>published||
    t!==b?.counters?.runner_t||a.runner_step_at!==b?.runner_step_at||
    a?.schema!=='beastbox-step-signal/v1'||!same(a.mask8,b.mask8)||
    !a.mask8?.slice(2,5).every(x=>x===true)||a.mask8.length!==8||
    transport?.method!=='github_checkpoint_blob_verified'||!hex(transport.source_bytes_sha256)||
    !same(transport,b.runner_transport))return null;
  if(prior&&t===prior.t)return {...prior,rate:prior.rate};
  if(prior&&(t<prior.t||at<=prior.at))return null;
  return {t,at,rate:prior?(t-prior.t)/((at-prior.at)/1000):null};
}
export function readPublicMeasurement(meta,cycle,manifest,prior=null) {
  if(meta?.schema!=='zeref-onyxx-live-meta/v1'||cycle?.schema!=='zeref-onyxx-layer-cycle/v1'||cycle.chain_verified!==true||meta.ledger?.verified!==true||meta.tick!==cycle.tick||meta.chain_seq!==cycle.chain_seq||meta.chain_head!==cycle.chain_head||!count(meta.tick)||!count(meta.chain_seq)||!hex(meta.chain_head))return null;
  const at=Date.parse(meta.generated_at_utc),r=meta.recorded_scan,c=meta.cond62;
  if(!finite(at)||!finite(Date.parse(cycle.generated_at_utc))||at<Date.parse(cycle.generated_at_utc)||at-Date.parse(cycle.generated_at_utc)>120000)return null;
  const scan=r?.schema==='qc67-coverage/v1'&&r.tick===meta.tick&&r.total===TARGET&&[r.total,r.unique_processed,r.replayed,r.dropped,r.lifetime_bytes].every(count)&&hex(r.table_sha256)&&hex(r.seal)&&r.unique_processed<=r.total&&r.lifetime_bytes*8===r.unique_processed+r.replayed&&same(r,cycle.recorded_scan);
  const total=scan?r.unique_processed+r.replayed:null;
  const rate=scan&&prior&&prior.table===r.table_sha256&&prior.tick<meta.tick&&prior.at<at&&count(prior.total)&&total>=prior.total?(total-prior.total)/((at-prior.at)/1000):null;
  const b=rebuild(cycle,at),h=cycle.her54?.output_condition54;
  const vectors=c?.schema==='beastbox-cond62/v1'&&c.width===62&&vec(c.vector62,62)&&mask(c.present_mask,62)&&c.vector62.every((v,i)=>c.present_mask[i]||v===0)&&vectorSha256(c.vector62)===c.vector_sha256&&b&&same(b.vector62,c.vector62)&&same(b.presentMask,c.present_mask)&&b.receipt.vector_sha256===c.vector_sha256&&vec(h,54)&&vectorSha256(h)===c.blocks?.her54_body?.body_summary_state_sha256;
  const a=meta.tick_synapse?.archive_synapse,p=manifest?.provenance,t=a?.candidate_training_receipt;
  const pinMatch=a?.checkpoint_restore_verified===true&&a?.source_pin_step===p?.training_steps&&hex(p?.checkpoint_sha256)&&a?.source_checkpoint_sha256===p.checkpoint_sha256&&count(t?.applied)&&count(t?.attempted)&&t.applied<=t.attempted&&finite(t?.actual_archive_slot_delta_path)&&t.actual_archive_slot_delta_path>=0;
  return {runner:vectors?readRunnerMeasurement(meta,cycle,prior?.runner):null,tick:meta.tick,at,total,table:scan?r.table_sha256:null,rate,scan:scan?r:null,timing:scan?scannerTiming(r):null,vectors:vectors?vectorSummary(b):null,archive:pinMatch?{applied:t.applied,attempted:t.attempted,delta:t.actual_archive_slot_delta_path,heartbeat:a.live_heartbeat_weight_write,pin:p.training_steps}:null};
}
export function recollectionCounts(runs,pin){
  const eligible=runs.filter(r=>Array.isArray(r.checks)&&r.checks.some(c=>['recollection_taught','recollection_control'].includes(c.kind)&&c.verdict!=='not_run'));
  const latest=eligible.filter(r=>r.pin_step===pin).at(-1)||eligible.at(-1);
  if(!latest)return null;
  const score=kind=>{const rows=latest.checks.filter(c=>c.kind===kind&&['pass','partial','miss'].includes(c.verdict));return {pass:rows.filter(c=>c.verdict==='pass').length,total:rows.length};};
  return {pin:latest.pin_step,run:latest.run_id,taught:score('recollection_taught'),control:score('recollection_control'),kind:'historical catechism'};
}
async function textHash(text){
  const data=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(data),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function verifyRecollection(wrapper,provenance){
  if(wrapper?.schema!=='zeref-public-recollection/v1'||!count(wrapper.pin_step)||wrapper.pin_step!==provenance?.training_steps||!hex(wrapper.checkpoint_sha256)||wrapper.checkpoint_sha256!==provenance?.checkpoint_sha256||!hex(wrapper.source_artifact_sha256)||!hex(wrapper.raw_receipt_sha256)||!finite(Date.parse(wrapper.generated_at_utc))||typeof wrapper.raw_receipt_json!=='string'||wrapper.raw_receipt_json.length>512000||await textHash(wrapper.raw_receipt_json)!==wrapper.raw_receipt_sha256)return null;
  let r;try{r=JSON.parse(wrapper.raw_receipt_json);}catch{return null;}
  if(r.schema!=='zeref-round-recollection/v1'||r.status!=='measured'||r.report_only!==true||r.gate_input!==false||r.selection_input!==false||r.route!=='checkpoint_native_engine_door_shape_replay_not_live'||r.teacher!=='off'||r.retrieval!=='off'||r.senses!=='off'||r.exposure_status!=='kept_optimizer_draw_receipt'||r.candidate_checkpoint_sha256!==wrapper.checkpoint_sha256||r.candidate_training_steps!==wrapper.pin_step||String(r.run_id)!==String(wrapper.workflow_run_id)||String(r.run_attempt)!==String(wrapper.workflow_run_attempt))return null;
  const result={pin:wrapper.pin_step,run:wrapper.workflow_run_id,at:wrapper.generated_at_utc,kind:'native trained-lesson proxy'};
  for(const arm of ['taught','control']){
    const s=r.summary?.candidate?.[arm]?.all,rows=r.verbatim?.candidate?.[arm];
    if(!s||!count(s.hits)||!count(s.scored)||!count(s.planned)||s.scored!==s.planned||!s.scored||s.hits>s.scored||!Array.isArray(rows)||rows.length!==s.scored||!rows.every(x=>typeof x.reply==='string'&&typeof x.hit==='boolean')||rows.filter(x=>x.hit).length!==s.hits)return null;
    result[arm]={pass:s.hits,total:s.scored};
  }
  if(result.taught.total!==result.control.total)return null;
  return result;
}
if(typeof document!=='undefined'){
  let current=null,previous=null,turn=null,recall=null,manifest=null,lastPair=null,recallFlight=null,recallPin=null,lastRecallAttempt=0,lastSignalAttempt=0,panelTimer=null;
  const values=new Map(Object.entries({
    'system-archive':'11,354,112 target counts; receipt pending','system-rate':'Awaiting backend scanner timing','system-archive-weight':'Checkpoint receipt pending','system-cond':'Vector receipt pending','system-runner':'Awaiting verified runner samples','system-micro':'Awaiting local micro fold','system-prefill':'Send a native turn first','system-turn':'Send a native turn first','system-recall':'Waiting for current pin receipt','system-device':'Local profile pending'}));
  const labels={'system-archive':'QC67 inventory and scan','system-rate':'Archive throughput','system-archive-weight':'Native archive synapses','system-cond':'Public HER54 / cond62','system-runner':'Backend numerical continuity','system-micro':'Local numerical continuity','system-prefill':'Actual Talk prefill','system-turn':'Local Hebbian','system-recall':'Recollection','system-device':'This device'};
  const put=(id,value)=>{if(values.has(id))values.set(id,value);else{const n=document.getElementById(id);if(n)n.textContent=value;}};
  const panel=()=>document.getElementById('system-measurements');
  function renderRows(){
    const parent=document.getElementById('system-measurement-rows');
    if(!parent||!panel()?.open)return;
    // Stable nodes avoid replacing receipt text or scrolling on every timer.
    for(const [key,value] of values){
      let item=parent.querySelector('[data-measurement="'+key+'"]');
      if(!item){item=document.createElement('div');item.dataset.measurement=key;const label=document.createElement('strong');label.textContent=labels[key];item.append(label,document.createElement('div'));parent.append(item);}
      if(item.lastElementChild.textContent!==value)item.lastElementChild.textContent=value;
    }
  }
  function paint(){
    const d=current;
    if(d){
      const age=(Date.now()-d.at)/1000,ageOk=finite(age)&&age>=0;
      put('system-age','Onyxx tick '+d.tick+' · '+(ageOk?Math.floor(age)+'s old':'clock mismatch')+' · '+(ageOk&&age<=900?'publication verified':'STALE or invalid clock'));
      const s=d.scan;
      put('system-archive',s?fmt(s.unique_processed)+' / '+fmt(s.total)+' unique · '+fmt(s.replayed)+' replayed · '+fmt(s.dropped)+' dropped · '+s.label+' · raw shot order '+s.raw_shot_order+' (historic counts, not live QPU)':'Archive counters not verified');
      const t=d.timing,pub=t?.publication??d.rate;
      put('system-rate','Scanner '+(finite(t?.scanner)?rateFmt(t.scanner)+' counts/s (measured backend wall time)':'pending timed backend receipt')+' · publication '+(finite(pub)?rateFmt(pub)+' counts/s between committed ticks':'awaiting verified interval'));
      put('system-archive-weight',d.archive?norm(d.archive.delta)+' path norm · '+fmt(d.archive.applied)+' / '+fmt(d.archive.attempted)+' accepted native writes · pin '+fmt(d.archive.pin)+' · '+(d.archive.heartbeat===true?'heartbeat writes reported':'training writes; heartbeat does not write native weights'):'Accepted checkpoint archive delta unavailable or pin mismatch');
      const f=ageOk?readFreshness(d,lastPair?.cycle):null;
      const runner=d.runner,runnerAge=runner?(Date.now()-runner.at)/1000:null;
      put('system-runner',runner?fmt(runner.t)+' numerical state steps · '+(finite(runner.rate)?rateFmt(runner.rate)+' steps/s over source interval':'awaiting second advancing sample')+' · '+(runnerAge>=0&&runnerAge<=480?'fresh':'STALE or invalid clock')+' · not language tokens or native weight writes':'Verified runner sample unavailable');
      put('system-cond',d.vectors&&f?d.vectors.present+'/62 publication vector parity · '+f.present+'/62 now present · Spark '+f.spark+'/36 · Step '+f.step+'/8 ('+(f.spark===36&&f.step===8?'fresh':'partial/stale')+') · '+d.vectors.hash.slice(0,12):'Public vector, source parity or clock not verified');
    }
    const micro=window.__zerefMicroContinuityReceipt;
    if(micro?.schema==='zeref-micro-continuity-status/v1')put('system-micro',fmt(micro.executed)+' numerical ticks · '+fmt(micro.persisted)+' durable · '+fmt(micro.pending)+' pending · '+(micro.active?'active':'paused')+' · last Δ '+norm(micro.last?.deltaL2)+' · '+rateFmt(micro.last?.computeMs)+' ms · DERIVED · '+fmt(micro.nativeTokensGenerated)+' extra native tokens / '+fmt(micro.committedHebbianTokenWrites)+' Hebbian commits');
    if(turn){
      const a=turn.adaptive?.tokenAccounting;
      put('system-turn',turn.adaptive?.readback_verified===true?norm(turn.adaptive.growth?.applied_delta_norm)+' local fast-weight delta, readback verified · pin '+fmt(turn.pin)+(a?' · '+fmt(a.evaluatedSelectedTokens)+'/'+fmt(a.selectedTokens)+' selected tokens evaluated · '+fmt(a.confirmedGraphUpdates)+' graph positions confirmed (includes prefill) · '+fmt(a.durableMatrixWrites)+' durable matrix writes · '+fmt(a.counterfactualDurableWrites)+' counterfactual durable writes':''):'Local fast-weight readback unavailable');
      put('system-prefill',turn.condition?turn.condition.presentMask.filter(Boolean).length+'/62 actual prefill hash matched · '+turn.condition.vector_sha256.slice(0,12):'Actual model prefill hash not verified');
    }
    if(recall)put('system-recall',recall.taught.pass+'/'+recall.taught.total+' taught · '+recall.control.pass+'/'+recall.control.total+' control · scored pin '+fmt(recall.pin)+(recall.pin===manifest?.provenance?.training_steps?' (current pin)':' (historical evaluation)')+' · '+recall.kind+' · not independent recollection proof');
    const p=window.__zerefReadDeviceProfile?.();
    if(p){
      const ev=Array.isArray(p.events)?p.events:[],load=[...ev].reverse().find(e=>e.stage==='resident'&&e.owner==='brain'&&finite(e.loadSeconds));
      const heaps=ev.map(e=>e.jsHeapBytes).filter(finite),est=[...ev].reverse().find(e=>finite(e.peakEstimateMiB));
      const mouth=p.latestMouthLoad?.seconds??load?.loadSeconds,heap=p.sampledJsHeapPeakBytes??(heaps.length?Math.max(...heaps):null);
      const nav=p.navigationTiming?.loadCompleteMs;
      put('system-device','Mouth load '+(finite(mouth)?mouth.toFixed(2)+'s'+(p.latestMouthLoad&&p.latestMouthLoad.bootAt!==p.bootAt?' (previous boot)':''):'not measured this session')+' · page load '+(finite(nav)?(nav/1000).toFixed(2)+'s':'unavailable')+' · observed tab reloads '+(p.reloadCount??'unavailable')+' · boots '+(p.bootCount??'unavailable')+' · BFCache restores '+(p.bfcacheRestoreCount??'unavailable')+' · JS heap sampled peak '+(finite(heap)?(heap/1048576).toFixed(2)+' MiB':'unavailable')+' · planned peak '+(est?est.peakEstimateMiB+' MiB (estimate)':'unavailable')+' · physical iPhone process RAM unavailable to Safari');
    }
    renderRows();
  }
  function acceptPair(x){
    if(!x?.meta)return;
    manifest=x.manifest||manifest;
    if(current&&x.meta.tick<current.tick)return;
    if(current&&current.tick!==x.meta.tick)previous=current;
    const next=readPublicMeasurement(x.meta,x.cycle,manifest,previous);
    if(next){
      if(next.runner&&current?.runner&&next.runner.t===current.runner.t)next.runner=current.runner;
      current=next;lastPair=x;
    }
    paint();if(panel()?.open)readRecall();
  }
  document.addEventListener('zeref-avatar-public-receipt',e=>acceptPair(e.detail));
  document.addEventListener('zeref-live-manifest',e=>{const old=manifest?.provenance?.checkpoint_sha256;manifest=e.detail;if(lastPair)acceptPair({...lastPair,manifest});if(old!==manifest?.provenance?.checkpoint_sha256){recall=null;recallPin=null;put('system-recall','Waiting for current pin receipt');if(panel()?.open)readRecall();}paint();});
  document.addEventListener('zeref-avatar-mapping',paint);
  document.addEventListener('zeref-micro-continuity',()=>{if(panel()?.open)paint();});
  document.addEventListener('zeref-live-turn-measurement',e=>{turn=e.detail;paint();});
  window.addEventListener('zeref-device-profile-change',paint);
  async function smallText(url,maxBytes){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
    let res;try{res=await fetch(url,{cache:'no-store',signal:controller.signal});}catch(e){clearTimeout(timer);throw e;}
    if(!res.ok){clearTimeout(timer);throw Error('receipt unavailable');}
    const declared=Number(res.headers.get('content-length'));
    if(finite(declared)&&declared>maxBytes){clearTimeout(timer);controller.abort();throw Error('receipt exceeds bounded read');}
    if(!res.body){try{const s=await res.text();if(s.length>maxBytes)throw Error('receipt exceeds bounded read');return s;}finally{clearTimeout(timer);}}
    const reader=res.body.getReader(),decoder=new TextDecoder();let size=0,text='';
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes)throw Error('receipt exceeds bounded read');text+=decoder.decode(value,{stream:true});}return text+decoder.decode();}
    finally{clearTimeout(timer);await reader.cancel().catch(()=>{});}
  }
  async function readRecall(force=false){
    const p=manifest?.provenance,sha=p?.checkpoint_sha256,button=document.getElementById('system-recall-read');
    if(!hex(sha)||recallFlight||window.__zerefPeakBusy||document.hidden)return;
    if(!force&&recall?.pin===p.training_steps&&recall.kind==='native trained-lesson proxy')return;
    if(!force&&recallPin===sha&&Date.now()-lastRecallAttempt<120000)return;
    lastRecallAttempt=Date.now();recallPin=sha;if(button)button.disabled=true;
    recallFlight=(async()=>{
      for(const branch of ['main','zeref-recollection-data']){
        try{
          const wrapper=JSON.parse(await smallText(BASE+branch+'/evidence/zeref-recollection-pins/'+sha+'.json',512000));
          const verified=await verifyRecollection(wrapper,p);
          if(verified&&manifest?.provenance?.checkpoint_sha256===sha){recall=verified;paint();return;}
        }catch{}
      }
      // A historical score is not a measurement of this pin. Only fetch the
      // larger historical ledger on explicit request; never beside generation.
      if(force&&!window.__zerefPeakBusy){
        try{
          const raw=await smallText(BASE+'main/evidence/zeref-catechism/ledger.jsonl',4000000);
          const rows=raw.split(/\r?\n/).filter(Boolean).map(JSON.parse);
          if(!rows.every((r,i)=>hex(r.record_hash)&&(i===0||r.prev_hash===rows[i-1].record_hash)))throw Error('ledger link mismatch');
          recall=recollectionCounts(rows,p.training_steps);
        }catch{}
      }
      if(!recall)put('system-recall','Current pin scored receipt pending; no score invented');
      paint();
    })().finally(()=>{recallFlight=null;if(button)button.disabled=false;});
    return recallFlight;
  }
  function requestSignals(force=false){
    if(!panel()?.open||document.hidden||window.__zerefPeakBusy||window.__zerefSafeMode)return;
    if(!force&&Date.now()-lastSignalAttempt<120000)return;
    const button=document.getElementById('system-signal-read');
    if(button&&!button.disabled){lastSignalAttempt=Date.now();button.click();}
  }
  function panelTick(force=false){
    if(panelTimer!==null){clearTimeout(panelTimer);panelTimer=null;}
    if(!panel()?.open||document.hidden)return;
    paint();requestSignals(force);readRecall();
    panelTimer=setTimeout(()=>panelTick(),30000);
  }
  panel()?.addEventListener('toggle',()=>panelTick(true));
  document.getElementById('system-recall-read')?.addEventListener('click',()=>readRecall(true));
  document.addEventListener('visibilitychange',()=>panelTick());
  // No timer while collapsed/hidden; a visible measurement panel only
  // reuses the existing single-flight read, never reloading the page.
  paint();if(panel()?.open)panelTick(true);
}
