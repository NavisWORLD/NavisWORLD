// NavisWORLD opt-in BYOK relay. No account credentials, AI binding, shared quota,
// private history or device signals. The bearer is scoped by the caller.
export const ORIGIN = 'https://navisworld.github.io';
export const MODELS = Object.freeze([
  '@cf/google/gemma-4-26b-a4b-it','@cf/openai/gpt-oss-20b','@cf/openai/gpt-oss-120b',
  '@cf/zai-org/glm-4.7-flash','@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/nvidia/nemotron-3-120b-a12b','@cf/ibm-granite/granite-4.0-h-micro',
]);
const PRIVATE=/\[key hidden\]|\b(?:password|api[_ -]?key|bearer token|secret key)\b|\b(?:ghp_|github_pat_|sk-)[a-z0-9_-]{8,}|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|https?:\/\/|-----BEGIN/i;
const headers={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Vary':'Origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:{...headers,'Content-Type':'application/json'}});
async function boundedJson(response,cap){
  const reader=response.body?.getReader();if(!reader)throw Error('empty');
  let bytes=0,raw='';const decoder=new TextDecoder();
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>cap){await reader.cancel();throw Error('oversize');}raw+=decoder.decode(value,{stream:true});}return JSON.parse(raw+decoder.decode());}finally{reader.releaseLock();}
}
const upstreamStatus=(status)=>[400,401,402,403,404,429].includes(status)?status:502;
export async function handle(request,fetchImpl=fetch){
  if(request.headers.get('Origin')!==ORIGIN)return new Response('Forbidden',{status:403,headers:{'Cache-Control':'no-store'}});
  const url=new URL(request.url),route=url.pathname.match(/^\/accounts\/([a-f0-9]{32})\/(models|chat\/completions)$/);
  if(!route||url.search)return reply(404,{error:'Unknown route'});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  const auth=request.headers.get('Authorization')||'';
  if(!/^Bearer [A-Za-z0-9_-]{20,128}$/.test(auth))return reply(401,{error:'A valid Cloudflare API token is required'});
  const key=auth.slice(7),base='https://api.cloudflare.com/client/v4/accounts/'+route[1]+'/ai';
  const upstream={Authorization:auth,'Content-Type':'application/json'};
  try{
    if(route[2]==='models'&&request.method==='GET'){
      const res=await fetchImpl(base+'/models/search?task=Text%20Generation&per_page=100',{headers:upstream,redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!res.ok){await res.body?.cancel();return reply(upstreamStatus(res.status),{error:'Cloudflare catalog unavailable'});}
      const data=await boundedJson(res,1024*1024);
      if(data.success!==true||!Array.isArray(data.result))return reply(502,{error:'Cloudflare catalog unavailable'});
      const ids=new Set(data.result.map(x=>x?.name));
      return reply(200,{data:MODELS.filter(x=>ids.has(x)).map(id=>({id})),catalog_only:true});
    }
    if(route[2]!=='chat/completions'||request.method!=='POST')return reply(405,{error:'Method not allowed'});
    if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))return reply(415,{error:'JSON required'});
    let data;try{data=await boundedJson(request,4096);}catch{return reply(400,{error:'Invalid or oversized lesson'});}
    const rows=data?.messages;
    if(!MODELS.includes(data?.model)||!Array.isArray(rows)||rows.length!==1||rows[0]?.role!=='user'||typeof rows[0].content!=='string')return reply(400,{error:'Select an allowed model and one public lesson'});
    const lesson=rows[0].content.trim();
    if(!lesson||[...lesson].length>500||PRIVATE.test(lesson)||lesson.includes(key))return reply(400,{error:'Public educational lesson only'});
    const n=Number(data.max_tokens);const max_tokens=Number.isInteger(n)&&n>0?Math.min(n,128):128;
    // Never use a shared key or paid-only model; free quota is enforced by
    // Cloudflare for accounts on Workers Free. Paid accounts have their own bill.
    const res=await fetchImpl(base+'/run/'+data.model,{method:'POST',headers:upstream,redirect:'error',signal:AbortSignal.timeout(14000),body:JSON.stringify({model:data.model,messages:[{role:'user',content:lesson}],max_tokens,stream:false,store:false,...(data.model==='@cf/google/gemma-4-26b-a4b-it'?{chat_template_kwargs:{enable_thinking:false}}:{})})});
    if(!res.ok){await res.body?.cancel();return reply(upstreamStatus(res.status),{error:'Cloudflare generation unavailable'});}
    const out=await boundedJson(res,65536),candidate=out?.result?.choices?.[0]?.message?.content;
    if(typeof candidate!=='string'||!candidate.trim()||candidate.length>4000||candidate.includes(key))return reply(502,{error:'No eligible teacher response'});
    const chunk=JSON.stringify({choices:[{delta:{content:candidate}}]});
    return new Response('data: '+chunk+'\n\ndata: [DONE]\n\n',{status:200,headers:{...headers,'Content-Type':'text/event-stream'}});
  }catch{return reply(502,{error:'Cloudflare teacher unavailable'});}
}
export default {fetch(request){return handle(request);}};
