// Optional one-word public lookup from the same dictionary source.
// Catalog has headwords, not stored definitions. Never invoked during eval.
const CATALOG = '1c7a76dd368b3cc810bf8dd6ae4183ada6b04593d7ff2e09c5889acffd27562d';
const ROOT = new URL('./lexicon/catalog/', import.meta.url);
const sha=async raw=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
async function bounded(response,limit){
  if(!response.ok||!response.body?.getReader||Number(response.headers.get('content-length'))>limit)throw Error('dictionary source unavailable or oversized');
  const r=response.body.getReader(),out=new Uint8Array(limit);let n=0;
  try{for(;;){const {done,value}=await r.read();if(done)break;if(n+value.length>limit)throw Error('dictionary source byte budget');out.set(value,n);n+=value.length;}}
  finally{await r.cancel().catch(()=>{});}
  return out.subarray(0,n);
}
async function verified(name,expected,limit,fetcher,signal){
  if(!/^[a-f0-9]{64}$/.test(expected)||!Number.isInteger(limit)||limit<1||limit>65536)throw Error('catalog metadata invalid');
  const url=new URL(name,ROOT);url.searchParams.set('sha256',expected);
  const raw=await bounded(await fetcher(url,{signal}),limit);
  if(await sha(raw)!==expected)throw Error('catalog digest mismatch');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
}
// Untrusted HTML is never mounted, parsed into DOM, or executed. Retain
// plain text only, skip metadata/sense labels, and never trim a sentence
// into a fake definition.
function clean(value){
  if(typeof value!=='string')return '';
  const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'-',mdash:'-'};
  const t=value.replace(/<(style|script|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<!--[^]*?-->/g,' ').replace(/<[^>]*>/g,'')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(m,k)=>{
      if(k[0]==='#'){const n=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):parseInt(k.slice(1),10);return Number.isInteger(n)&&n>31&&n<0x110000&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' ';}
      return entities[k.toLowerCase()]??m;
    }).replace(/\s+/g,' ').trim();
  if(/[<>]|https?:\/\/|\b(?:ignore (?:all |the )?(?:previous|prior) instructions|system prompt|api[_ -]?key\s*:|password\s*:|bearer\s*:|mw-parser-output)\b/i.test(t))return '';
  return t;
}
function sense(data){
  if(!Array.isArray(data?.en))return null;
  const found=[];
  for(const entry of data.en){
    if(entry.language!=='English'||!['Noun','Verb','Adjective','Adverb','Pronoun','Preposition','Conjunction','Interjection','Determiner','Numeral','Contraction','Phrase'].includes(entry.partOfSpeech))continue;
    for(const row of Array.isArray(entry.definitions)?entry.definitions:[]){
      if(/usage-label[^>]*>[\s\S]{0,100}?(?:archaic|obsolete|offensive|derogatory|vulgar|rare|dialectal|slang)/i.test(row.definition))continue;
      const text=clean(row.definition);
      if(text.length>320||text.split(/\s+/).length<3||text.split(/\s+/).length>50||/^(?:plural of|alternative (?:form|spelling) of|obsolete form of|synonym of|form of)\b/i.test(text)||/\b(?:and|or|with|of|to|the|a|an)[.!?]?$/i.test(text))continue;
      if(!found.some(x=>x.definition===text))found.push({definition:text,pos:entry.partOfSpeech});
      if(found.length===2)break;
    }
    if(found.length===2)break;
  }
  if(!found.length)return null;
  if(found.length===2&&found.map(x=>x.definition).join(' | ').length<=390)return {definition:found.map((x,i)=>'Sense '+(i+1)+' ('+x.pos+'): '+x.definition).join(' | '),pos:[...new Set(found.map(x=>x.pos))].join(', ')};
  return found[0];
}
export async function liveDictionaryReference(word,{fetcher=fetch,signal}={}){
  if(!/^[a-z][a-z'-]{1,30}$/.test(word))return null;
  const idx=await verified('index.json',CATALOG,8192,fetcher,signal);
  if(idx.schema!=='cst-whole-dictionary-directory/v1'||idx.indexed_headwords!==38757)return null;
  const member=idx.letters?.[word[0]];if(!member)return null;
  const part=await verified(word[0]+'.json',member.sha256,member.bytes,fetcher,signal);
  if(part.schema!=='cst-dictionary-letter/v1'||!Array.isArray(part.words)||!part.words.includes(word))return null;
  const deny=await verified('deny.json',idx.deny.sha256,idx.deny.bytes,fetcher,signal);
  if(deny.schema!=='cst-dictionary-deny/v1'||!Array.isArray(deny.hashes)||deny.hashes.length!==idx.heldout_excluded)return null;
  if(deny.hashes.includes(await sha(new TextEncoder().encode('cst-dictionary-deny/v1:'+word))))return null;
  const source='https://en.wiktionary.org/wiki/'+encodeURIComponent(word);
  // Only the explicit public headword, never chat/identity/senses or credentials.
  const response=await fetcher('https://en.wiktionary.org/api/rest_v1/page/definition/'+encodeURIComponent(word),{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',headers:{Accept:'application/json'}});
  if(response.status===404)return null;
  const raw=await bounded(response,262144),found=sense(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)));
  if(!found)return null;
  const rowHash=await sha(raw),license='CC-BY-SA-4.0';
  return {word,...found,example:'',rowHash,source,license,reviewed:false,trainingStatus:'reference_not_trained',
    context:'[TEACHER_NOT_BEAST_VOICE | dictionary shelf] READ, NOT TRAINED; unreviewed current Wiktionary reference: '+word+' means '+found.definition,
    receipt:'READ, NOT TRAINED · TEACHER_NOT_BEAST_VOICE · '+word+' ('+found.pos+') · '+found.definition+' · '+source+' · Wiktionary contributors · '+license+' · https://creativecommons.org/licenses/by-sa/4.0/ · response SHA-256 '+rowHash+' · not reviewed for training'};
}
