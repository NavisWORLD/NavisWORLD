// Read verified public pairs and actual local receipts, without entering the
// inference loop, allocating another model, requesting sensors or reloading.
import {vectorSha256} from './zeref-brain/cond62.mjs';
const count=v=>Number.isSafeInteger(v)&&v>=0;
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const fmt=v=>count(v)?v.toLocaleString('en-US'):'unavailable';
const norm=v=>finite(v)?v.toPrecision(6):'unavailable';
export function readPublicMeasurement(meta,cycle,manifest,prior=null) {
  if(meta?.schema!=='zeref-onyxx-live-meta/v1'||cycle?.schema!=='zeref-onyxx-layer-cycle/v1'||cycle.chain_verified!==true||meta.tick!==cycle.tick||meta.chain_seq!==cycle.chain_seq||meta.chain_head!==cycle.chain_head||!count(meta.tick)||!/^[a-f0-9]{64}$/.test(meta.chain_head||''))return null;
  const at=Date.parse(meta.generated_at_utc),r=meta.recorded_scan,c=meta.cond62;
  if(!finite(at))return null;
  const scan=r?.schema==='qc67-coverage/v1'&&[r.total,r.unique_processed,r.replayed,r.dropped,r.lifetime_bytes].every(count)&&r.unique_processed<=r.total&&r.lifetime_bytes*8===r.unique_processed+r.replayed;
  const total=scan?r.unique_processed+r.replayed:null;
  const rate=scan&&prior&&prior.table===r.table_sha256&&prior.tick<meta.tick&&prior.at<at&&count(prior.total)&&total>=prior.total?(total-prior.total)/((at-prior.at)/1000):null;
  const vectors=c?.width===62&&Array.isArray(c.vector62)&&c.vector62.length===62&&c.vector62.every(v=>finite(v)&&Math.abs(v)<=1)&&Array.isArray(c.present_mask)&&c.present_mask.length===62&&c.present_mask.every(v=>typeof v==='boolean')&&c.vector62.every((v,i)=>c.present_mask[i]||v===0)&&vectorSha256(c.vector62)===c.vector_sha256;
  const a=meta.tick_synapse?.archive_synapse,p=manifest?.provenance,t=a?.candidate_training_receipt;
  const pinMatch=a?.checkpoint_restore_verified===true&&a?.source_pin_step===p?.training_steps&&a?.source_checkpoint_sha256===p?.checkpoint_sha256;
  return {tick:meta.tick,at,total,table:scan?r.table_sha256:null,rate,scan:scan?r:null,vectors:vectors?{present:c.present_mask.filter(Boolean).length,spark:c.present_mask.slice(18,54).filter(Boolean).length,step:c.present_mask.slice(54).filter(Boolean).length,hash:c.vector_sha256}:null,archive:pinMatch?{applied:t?.applied,attempted:t?.attempted,delta:t?.actual_archive_slot_delta_path,heartbeat:a.live_heartbeat_weight_write,pin:p.training_steps}:null};
}
export function recollectionCounts(runs,pin){
  const eligible=runs.filter(r=>Array.isArray(r.checks)&&r.checks.some(c=>['recollection_taught','recollection_control'].includes(c.kind)&&c.verdict!=='not_run'));
  const latest=eligible.filter(r=>r.pin_step===pin).at(-1)||eligible.at(-1);
  if(!latest)return null;
  const score=kind=>{const rows=latest.checks.filter(c=>c.kind===kind&&['pass','partial','miss'].includes(c.verdict));return {pass:rows.filter(c=>c.verdict==='pass').length,total:rows.length};};
  return {pin:latest.pin_step,run:latest.run_id,taught:score('recollection_taught'),control:score('recollection_control')};
}
if(typeof document!=='undefined'){
  let current=null,previous=null,turn=null,recall=null,manifest=null,lastPair=null;
  const values=new Map(Object.entries({
    'system-archive':'11,354,112 target counts; receipt pending','system-rate':'Awaiting two ticks','system-archive-weight':'Checkpoint receipt pending','system-cond':'Vector receipt pending','system-prefill':'Send a native turn first','system-turn':'Send a native turn first','system-recall':'Read latest scored receipts','system-device':'Local profile pending'}));
  const labels={'system-archive':'QC67 inventory and scan','system-rate':'Publication throughput','system-archive-weight':'Native archive synapses','system-cond':'Public HER54 / cond62','system-prefill':'Actual Talk prefill','system-turn':'Local Hebbian','system-recall':'Recollection','system-device':'This device'};
  const put=(id,value)=>{const n=document.getElementById(id);if(n)n.textContent=value;else if(values.has(id))values.set(id,value);};
  function renderRows(){
    const parent=document.getElementById('system-measurement-rows');
    if(!parent||!document.getElementById('system-measurements')?.open)return;
    parent.textContent='';
    for(const [key,value] of values){
      const item=document.createElement('div'),label=document.createElement('strong'),val=document.createElement('div');
      label.textContent=labels[key];val.textContent=value;item.append(label,val);parent.append(item);
    }
  }
  function paint(){
    const d=current;
    if(d){
      const age=Math.max(0,Math.floor((Date.now()-d.at)/1000));
      put('system-age','Onyxx tick '+d.tick+' · '+age+'s old · '+(age<=900?'within publication freshness window':'STALE'));
      const s=d.scan;
      put('system-archive',s?fmt(s.unique_processed)+' / '+fmt(s.total)+' unique · '+fmt(s.replayed)+' replayed · '+fmt(s.dropped)+' dropped · '+s.label+' · raw shot order '+s.raw_shot_order:'Archive counters not verified');
      put('system-rate',finite(d.rate)?d.rate.toFixed(2)+' counts/s between committed publications (not scanner CPU speed)':'Waiting for two distinct verified publication ticks');
      put('system-archive-weight',d.archive?norm(d.archive.delta)+' path norm · '+fmt(d.archive.applied)+' / '+fmt(d.archive.attempted)+' accepted native writes · pin '+fmt(d.archive.pin)+' · '+(d.archive.heartbeat===true?'heartbeat writes reported':'training writes; heartbeat does not write native weights'):'Accepted checkpoint archive delta unavailable or pin mismatch');
      put('system-cond',d.vectors?d.vectors.present+'/62 public vector hash verified · Spark '+d.vectors.spark+'/36 · Step '+d.vectors.step+'/8 · '+d.vectors.hash.slice(0,12):'Public vector hash or mask not verified');
    }
    if(turn){
      put('system-turn',turn.adaptive?.readback_verified===true?norm(turn.adaptive.growth?.applied_delta_norm)+' local fast-weight delta, readback verified · pin '+fmt(turn.pin):'Local fast-weight readback unavailable');
      put('system-prefill',turn.condition?turn.condition.presentMask.filter(Boolean).length+'/62 actual prefill hash matched · '+turn.condition.vector_sha256.slice(0,12):'Actual model prefill hash not verified');
    }
    if(recall)put('system-recall',recall.taught.pass+'/'+recall.taught.total+' taught · '+recall.control.pass+'/'+recall.control.total+' control · scored pin '+fmt(recall.pin)+(recall.pin===manifest?.provenance?.training_steps?' (current pin)':' (historical evaluation)'));
    const p=window.__zerefReadDeviceProfile?.();
    if(p){
      const load=[...p.events].reverse().find(e=>e.stage==='resident'&&e.owner==='brain'&&finite(e.loadSeconds));
      const heaps=p.events.map(e=>e.jsHeapBytes).filter(finite);
      const est=[...p.events].reverse().find(e=>finite(e.peakEstimateMiB));
      put('system-device','Mouth load '+(load?load.loadSeconds.toFixed(2)+'s':'not measured this session')+' · observed same-tab reloads '+(p.reloadCount??'unavailable')+' · boots '+p.bootCount+' · JS heap sampled peak '+(heaps.length?(Math.max(...heaps)/1048576).toFixed(2)+' MiB':'unavailable')+' · planned peak '+(est?est.peakEstimateMiB+' MiB (estimate)':'unavailable')+' · physical iPhone process RAM unavailable to Safari');
    }
    renderRows();
  }
  document.addEventListener('zeref-avatar-public-receipt',e=>{
    const x=e.detail;if(!x?.meta)return;
    manifest=x.manifest||manifest;lastPair=x;
    if(current&&current.tick!==x.meta.tick)previous=current;
    const next=readPublicMeasurement(x.meta,x.cycle,manifest,previous);
    if(next)current=next;
    paint();
  });
  document.addEventListener('zeref-live-manifest',e=>{manifest=e.detail;if(lastPair){current=readPublicMeasurement(lastPair.meta,lastPair.cycle,manifest,previous);paint();}});
  document.addEventListener('zeref-avatar-mapping',paint);
  document.addEventListener('zeref-live-turn-measurement',e=>{turn=e.detail;paint();});
  window.addEventListener('zeref-device-profile-change',paint);
  document.getElementById('system-measurements')?.addEventListener('toggle',paint);
  document.getElementById('system-recall-read')?.addEventListener('click',async()=>{
    const button=document.getElementById('system-recall-read');button.disabled=true;
    try{
      if(window.__zerefPeakBusy)throw Error('Wait for the current generation');
      const res=await fetch('https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-catechism/ledger.jsonl',{cache:'no-store'});
      if(!res.ok)throw Error('ledger unavailable');
      const raw=await res.text();if(raw.length>4_000_000)throw Error('ledger exceeds bounded read');
      const rows=raw.split(/\r?\n/).filter(Boolean).map(JSON.parse);
      if(!rows.every((r,i)=>/^[a-f0-9]{64}$/.test(r.record_hash||'')&&(i===0||r.prev_hash===rows[i-1].record_hash)))throw Error('ledger link mismatch');
      recall=recollectionCounts(rows,manifest?.provenance?.training_steps);
      if(!recall)put('system-recall','No scored recollection rows found');
      paint();
    }catch(e){put('system-recall','Read unavailable: '+e.message);}
    finally{button.disabled=false;renderRows();}
  });
  paint();
}
