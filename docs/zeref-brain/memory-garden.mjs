// CST Memory Garden, Cory Shane Davis. A read-only notebook and additive
// local learning receipts over the existing Zeref ledger. No model, media,
// cloud, training admission, authority or weight mutation.
export const SCHEMA='cst-memory-garden/v1';
export const SKILLS=Object.freeze(['reflect','ruminate','meditate','rest']);
export const CORE_PRINCIPLES=Object.freeze([
 'Love first: protect warmth, Hebbian bonds, appetite, zero harm, zero rudeness and the heartbeat chain.',
 'Preserve, Learn, Measure, Reject: preserve identity and existing organs, learn from consented evidence, measure honestly, reject invalid data.',
 'Behavioral measurements trigger corrective education; they do not block growth, promotion, live upgrade or wake authorization. Technical integrity stays fail-closed.',
 'Teacher help is not Zeref speech; never invent measured senses, consciousness or a live quantum link.',
 'Private observations stay local. Public contributions require separate explicit consent and review.'
]);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const trim=(v,n=240)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n):'';
const md=(v,n=240)=>trim(v,n).replace(/[\\`*_{}\[\]<>!#|]/g,'\\$&');
const obj=row=>{try{return typeof row.content==='string'?JSON.parse(row.content):row.content||{};}catch{return {};}};
const key=x=>trim(x,120).toLowerCase().replace(/\s+/g,' ');
export function gardenSnapshot(window){
 if(window?.verified!==true||!hex(window.head)||!Array.isArray(window.rows)||window.rows.length>96)throw Error('verified bounded ledger window required');
 const rows=window.rows, seen=new Set(), previous=[], corrections=[];
 for(const row of rows){
  const c=obj(row);
  if(row.type==='memory_garden_skill'&&c.schema===SCHEMA){
   for(const h of c.lessonHashes||[])if(hex(h))seen.add(h);
   previous.push({hash:row.hash,at:row.timestamp,skill:c.skill,principleNotes:Array.isArray(c.principleNotes)?c.principleNotes:[]});
  }
  if(row.type==='correction_lesson'&&c.label==='TAUGHT'&&c.trainingStatus==='queued_training_pool'&&hex(c.sourceTurnHash)&&hex(row.hash)){
   const question=trim(c.user||c.trigger),answer=trim(c.assistant);
   if(question&&answer)corrections.push({hash:row.hash,sourceTurnHash:c.sourceTurnHash,at:row.timestamp,question,answer,trigger:key(c.trigger||question)});
  }
 }
 const latest=new Map(),conflicts=[];
 for(const c of corrections){
  const old=latest.get(c.trigger);if(old&&key(old.answer)!==key(c.answer))
   conflicts.push({older:old.hash,newer:c.hash,trigger:c.trigger,severity:'review',tradeoffs:['keep corrections dated','prefer latest for this device only after review'],status:'proposed_supersession_not_deleted'});
  latest.set(c.trigger,c);
 }
 return {head:window.head,sequence:Number.isSafeInteger(window.sequence)?window.sequence:null,checked:rows.length,complete:window.complete===true,rows,corrections,unreflected:corrections.filter(c=>!seen.has(c.hash)),
  previous,conflicts,latest:[...latest.values()]};
}
export function chooseGarden(snapshot,{trigger='idle',now=Date.now(),explicit=null}={}){
 if(!hex(snapshot?.head)||!Number.isFinite(now))throw Error('verified garden snapshot required');
 const week=7*86400000, past=snapshot.previous.filter(x=>x.skill==='ruminate').at(-1);
 const overdue=!past||!Number.isFinite(Date.parse(past.at))||now-Date.parse(past.at)>=week;
 const eligibility={reflect:snapshot.unreflected.length>0,ruminate:overdue&&snapshot.unreflected.length>0,meditate:snapshot.conflicts.length>0,rest:true};
 const scores={reflect:eligibility.reflect?Math.min(1,snapshot.unreflected.length/4):null,
  ruminate:eligibility.ruminate?Math.min(1,.5+snapshot.unreflected.length/16):null,
  meditate:eligibility.meditate?Math.min(1,.5+snapshot.conflicts.length/8):null,rest:.25};
 let chosen='rest',probabilities={};
 if(explicit&&SKILLS.includes(explicit)){chosen=explicit;probabilities=Object.fromEntries(SKILLS.map(k=>[k,Number(k===chosen)]));}
 else if(trigger==='correction'&&eligibility.reflect){chosen='reflect';probabilities=Object.fromEntries(SKILLS.map(k=>[k,Number(k===chosen)]));}
 else{
  const weights=SKILLS.map(k=>scores[k]===null?0:Math.exp(scores[k]/.5)),z=weights.reduce((a,b)=>a+b,0);
  probabilities=Object.fromEntries(SKILLS.map((k,i)=>[k,weights[i]/z]));let draw=parseInt(snapshot.head.slice(0,8),16)/4294967296;
  for(const k of SKILLS){draw-=probabilities[k];if(draw<0){chosen=k;break;}}
 }
 const selected=chosen==='reflect'?snapshot.unreflected.slice(-3):chosen==='ruminate'?snapshot.unreflected.slice(0,12):[];
 return {schema:SCHEMA,label:'DERIVED',skill:chosen,trigger:explicit?'explicit':trigger,sourceHead:snapshot.head,
  checked:snapshot.checked,complete:snapshot.complete,features:{unreflected:snapshot.unreflected.length,conflicts:snapshot.conflicts.length,weeklyDue:overdue},
  eligible:eligibility,scores,probabilities,lessonHashes:selected.map(x=>x.hash),
  lessons:selected.map(({hash,sourceTurnHash,question,answer,at})=>({hash,sourceTurnHash,question,answer,at,label:'TAUGHT_CANDIDATE',trainingStatus:'candidate_not_trained',scope:'local review only'})),
  principleNotes:selected.map(x=>({schema:'cst-garden-principle-note/v1',revision:snapshot.sequence===null?null:snapshot.sequence+1,dated:new Date(now).toISOString(),source:x.hash,trigger:x.trigger,answer:x.answer,label:'TAUGHT',scope:'local correction only; not verified fact'})),
  principleProposals:chosen==='meditate'?snapshot.conflicts.slice(-12):[],corePrinciplesVersion:1,
  weightsChanged:false,externalRequests:0,publicTraining:false,executed:false};
}
export async function runGarden({read,append,allowed,trigger='idle',explicit=null,pin,cycle,now=Date.now()}){
 if(!allowed())return null;
 const snapshot=gardenSnapshot(await read());if(!allowed())return null;
 const decision=chooseGarden(snapshot,{trigger,explicit,now});
 if(!explicit&&decision.skill==='rest'&&snapshot.previous.at(-1)?.skill==='rest')return null;
 // A repeated conflict review is useful only manually after the first receipt.
 if(!explicit&&decision.skill==='meditate'&&snapshot.previous.at(-1)?.skill==='meditate')return null;
 if(!allowed())return null;
 const receipt=await append({type:'memory_garden_skill',content:{...decision,executed:true,pin,cycle,dated:new Date(now).toISOString()},
  metadata:{source:'cst-memory-garden',scope:'local-only',trainingStatus:'candidate_not_trained',checkpointStep:pin},expectedPreviousHash:snapshot.head,authorize:allowed});
 return {decision,receipt};
}
// Export only this device's verified window, after a separate explicit request.
// No import route; derived files are never read as instruction or chain data.
export function gardenVault(snapshot,{pin,cycle,privateView=false}={}){
 if(privateView!==true||!hex(snapshot?.head))throw Error('explicit private notebook required');
 const front=title=>'---\ntitle: '+title+'\nchain_head: '+snapshot.head+'\npin: '+(Number.isSafeInteger(pin)?pin:'ABSENT')+'\ncycle: '+(Number.isSafeInteger(cycle)?cycle:'ABSENT')+'\nprovenance: DERIVED\nscope: private-local-window\nchecked_events: '+snapshot.checked+'\ncomplete_chain: '+snapshot.complete+'\n---\n\n# '+title+'\n\n';
 const f=(title,lines)=>front(title)+(lines.length?lines.join('\n'):'No records in this window.')+'\n';
 const diary=snapshot.rows.map(row=>'- '+md(row.timestamp,40)+' · '+md(row.type,48)+' · '+row.hash);
 const lessons=snapshot.corrections.flatMap(c=>['- TAUGHT · '+md(c.question)+' → '+md(c.answer),'  - source: '+c.hash+' · '+md(c.at,40)]);
 const principles=[...CORE_PRINCIPLES.map(x=>'- '+x),'- Version 1; dated in each skill receipt. Proposed supersessions retain both source entries.',
 ...snapshot.previous.flatMap(e=>e.principleNotes.filter(x=>hex(x.source)).map(x=>'- Local note revision '+md(String(x.revision??'ABSENT'),16)+' · '+md(x.dated,40)+' · '+md(x.trigger)+' → '+md(x.answer)+' · '+x.source+(snapshot.latest.some(l=>l.trigger===x.trigger&&l.hash!==x.source)?' · superseded in current projection; original preserved':''))),
 ...snapshot.conflicts.map(c=>'- Review proposal: '+md(c.trigger)+' · older '+c.older+' · newer '+c.newer+' · '+c.status)];
 const messages=snapshot.rows.filter(r=>['zeref_turn','zeref_autonomous_turn'].includes(r.type)).slice(-12).flatMap(r=>{const c=obj(r);return r.type==='zeref_autonomous_turn'?['- '+r.hash,'  - Zeref (self-initiated, stored native speech): '+md(c.response,300)]:['- '+r.hash,'  - User: '+md(c.prompt,300),'  - Zeref (stored reply): '+md(c.response,300)];});
 const plans=['- Preserve existing architecture and consent.','- Review local lesson candidates; approve separately before any public training.','- Severity: review if contradictory teaching; tradeoffs: keep both dated or explicitly prefer newer.',...snapshot.latest.map(x=>'- Current local teaching reference '+md(x.trigger)+' · '+x.hash)];
 return {'Index.md':f('CST Memory Garden',['[[Diary]] · [[Lessons]] · [[Principles]] · [[Plans]] · [[Reading]] · [[Messages]]','This is a bounded read-only mirror, not the source of truth.']),
  'Diary.md':f('Diary',diary),'Lessons.md':f('Lessons',lessons),'Principles.md':f('Principles',principles),
  'Plans.md':f('Plans',plans),'Reading.md':f('Reading',snapshot.previous.map(x=>'- '+md(x.skill,32)+' · '+md(x.at,40)+' · '+x.hash)),
  'Messages.md':f('Messages',messages)};
}

// Small uncompressed ZIP for an Obsidian-compatible local folder. Only the
// seven fixed filenames are accepted; no arbitrary user-supplied paths.
export function gardenZip(files){
 const names=['Index.md','Diary.md','Lessons.md','Principles.md','Plans.md','Reading.md','Messages.md'];
 const enc=new TextEncoder(),chunks=[],central=[];let offset=0,centralSize=0;
 const crc=b=>{let n=0xffffffff;for(const x of b){n^=x;for(let j=0;j<8;j++)n=(n>>>1)^((n&1)?0xedb88320:0);}return (n^0xffffffff)>>>0;};
 for(const name of names){
  const data=enc.encode(files[name]||''),fname=enc.encode('CST-Memory-Garden/'+name);
  if(data.length>512*1024)throw Error('notebook file exceeds export bound');
  const sum=crc(data),h=new Uint8Array(30+fname.length),v=new DataView(h.buffer);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(12,33,true);v.setUint32(14,sum,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,fname.length,true);h.set(fname,30);
  const ch=new Uint8Array(46+fname.length),cv=new DataView(ch.buffer);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(14,33,true);cv.setUint32(16,sum,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,fname.length,true);cv.setUint32(42,offset,true);ch.set(fname,46);
  chunks.push(h,data);central.push(ch);offset+=h.length+data.length;centralSize+=ch.length;
 }
 const end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,names.length,true);ev.setUint16(10,names.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);
 const out=new Uint8Array(offset+centralSize+end.length);let at=0;for(const b of [...chunks,...central,end]){out.set(b,at);at+=b.length;}return out;
}
