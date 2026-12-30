// Original local CST procedures. Concept credit: Timothy White / Farnsworth.
// No upstream code, external runtime, remote vectors, or private sharing.
const PUBLIC_KEY='047c7c994490f9cfb017e7ace54560eab16fe93b79ebda3d3979007a7ae6c838c639eecb4489224942f0d39d0ac0145ca26fa3f21ae890fcb10d6ed3ffe3cc8b90';
const MAX_BYTES=196608;
const SCHEMA='zeref-local-skill-route/v1';
const attribution='Timothy White / Farnsworth (skill-memory concept); Cory Shane Davis / CST (local implementation)';
const pii=/@|https?:\/\/|\b(?:secret|password|passcode|api key|token key|private key|address|social security|ssn|credit card|planetary)\b|(?:\d[\s().+-]*){7,}/i;
const encoder=new TextEncoder();
const bytesFromHex=h=>Uint8Array.from(h.match(/../g)||[],x=>parseInt(x,16));
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const digest=async t=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(t)));
const result=(status,extra={})=>({schema:SCHEMA,label:'PLANETARY',status,source:'signed local CST procedures',attribution,scope:'public_local_only',external_calls:0,private_sharing:false,training_admission:'none',new_hebbian_writes:0,...extra});
const safeQuery=q=>typeof q==='string'&&q.length>=1&&q.length<=512&&/^[\x00-\x7f]*$/.test(q)&&!pii.test(q);
const normalize=q=>(q.toLowerCase().match(/[a-z0-9]+/g)||[]).join(' ');
export async function verifySkillCatalog(raw){
  if(typeof raw!=='string'||encoder.encode(raw).length>MAX_BYTES)throw Error('catalog byte cap');
  const doc=JSON.parse(raw);
  if(doc.schema!=='zeref-signed-skill-envelope/v1'||typeof doc.payload!=='string'||!/^[a-f0-9]{128}$/.test(doc.signature)||await digest(doc.payload)!==doc.sha256)throw Error('catalog envelope integrity');
  const key=await crypto.subtle.importKey('raw',bytesFromHex(PUBLIC_KEY),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,bytesFromHex(doc.signature),encoder.encode(doc.payload)))throw Error('catalog signature');
  const obj=JSON.parse(doc.payload),rows=obj.rows,screen=obj.screen;
  if(obj.schema!=='zeref-local-skill-catalog/v1'||obj.scope!=='public_local_only'||!Array.isArray(rows)||rows.length<1||rows.length>16||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('catalog scope');
  for(const r of rows){
    if(!/^[a-z]+$/.test(r.id)||typeof r.procedure!=='string'||r.procedure.length<10||r.procedure.length>150||pii.test(r.procedure)||!Array.isArray(r.groups)||r.groups.length!==2||r.groups.some(g=>!Array.isArray(g)||g.length<1||g.length>32||g.some(t=>typeof t!=='string'||!/^[a-z]+$/.test(t))))throw Error('catalog row');
  }
  for(const k of ['blocked16','gate16']){
    const h=screen?.[k];if(!Array.isArray(h)||h.length<1||h.length>12000||new Set(h).size!==h.length||h.some(x=>typeof x!=='string'||!/^[a-f0-9]{16}$/.test(x)))throw Error('catalog screen');
  }
  return {...obj,sha256:doc.sha256};
}
export async function routeSkillCatalog(catalog,query,{evaluation=false}={}){
  if(evaluation)return result('evaluation_disabled');
  if(!safeQuery(query))return result('private_or_unsupported_query');
  const norm=normalize(query);if(!norm)return result('no_match');
  const hash=(await digest(norm)).slice(0,16);
  if(catalog.screen.blocked16.includes(hash)||catalog.screen.gate16.includes(hash))return result('heldout_screened');
  const words=new Set(norm.split(' ')),ranked=[];
  for(const row of catalog.rows){
    const [a,b]=row.groups.map(g=>g.filter(w=>words.has(w)));
    if(!a.some(x=>b.some(y=>x!==y)))continue;
    ranked.push({score:new Set([...a,...b]).size,row});
  }
  ranked.sort((a,b)=>b.score-a.score||(a.row.id<b.row.id?-1:a.row.id>b.row.id?1:0));
  if(!ranked.length)return result('no_match');
  if(ranked.length>1&&ranked[0].score===ranked[1].score)return result('ambiguous');
  const {score,row}=ranked[0],guidance='PLANETARY | TEACHER_NOT_BEAST_VOICE | procedure '+row.id+': '+row.procedure;
  return result('selected',{signature_verified:true,catalog_sha256:catalog.sha256,skill:row.id,matched_terms:score,guidance_sha256:await digest(guidance),guidance,confidence_kind:'two_distinct_lexical_groups',confidence:Math.min(1,.75+.05*(score-2))});
}
let loaded=null;
async function loadCatalog(){
  if(!loaded){
    loaded=(async()=>{
      const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),4000);
      try{
        const res=await fetch(new URL('./local-skill-catalog.json?v=45f4ee4e31b2750e69b050578e78ec01468fe40706e37aba2552645120e342d4',import.meta.url),{signal:ctrl.signal,cache:'force-cache'});
        if(!res.ok)throw Error('catalog unavailable');
        const declared=Number(res.headers.get('content-length'));
        if(declared>MAX_BYTES)throw Error('catalog byte cap');
        if(!res.body)throw Error('catalog stream unavailable');
        const reader=res.body.getReader(),decoder=new TextDecoder();let length=0,raw='';
        try{
          for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>MAX_BYTES)throw Error('catalog byte cap');raw+=decoder.decode(value,{stream:true});}
          return await verifySkillCatalog(raw+decoder.decode());
        }finally{await reader.cancel().catch(()=>{});}
      }finally{clearTimeout(timer);}
    })().catch(error=>{loaded=null;throw error;});
  }
  return loaded;
}
export async function selectLocalSkill(query,options={}){
  if(options.evaluation)return result('evaluation_disabled');
  if(!safeQuery(query))return result('private_or_unsupported_query');
  // Before loading the tiny signed bundle, require general task-word evidence.
  if(!/\b(?:camera|eyes|sight|see|seeing|vision|light|sound|hear|hearing|microphone|sensor|signals|senses|define|definition|meaning|mean|calculate|compute|arithmetic|sum|subtract|divide|multiply|equation|numbers|recall|remember|earlier|previous|before|prior|conversation|compare|contrast|difference|different|similar|similarity|explain|reason|why|cause|purpose|summarize|summary|summarise|condense|clarify|ambiguous|unclear|confused|understand|misunderstood)\b/i.test(query))return result('no_match');
  try{return await routeSkillCatalog(await loadCatalog(),query,options);}catch(e){return result('unavailable',{reason:e?.name||'Error'});}
}
export function skillReceipt(selection,present){
  if(!selection)return null;
  const {guidance,...copy}=selection;
  return {...copy,prompt_present:present===true,status:present===true?'attached':selection.status==='selected'?'budget_dropped':selection.status};
}
