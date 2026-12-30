// Exact loaded-tokenizer budget, after every guest context / codec / history
// addition. This only bounds the resident inference view; no ledger edits.
const finiteInt = x => Number.isSafeInteger(x) && x >= 32 && x <= 1000000;
export function helperContextLimit(config={}, tokenizer={}, requested=2048) {
  const limits=[config.max_position_embeddings,config.n_positions,config.max_sequence_length,config.seq_length,tokenizer.model_max_length].filter(finiteInt);
  return Math.min(finiteInt(requested)?requested:512,...(limits.length?limits:[512]));
}
export function boundHelperInput({tokenizer,config={},input,isChat=false,maxNew=48,requested=2048}) {
  if(!tokenizer?.encode||!tokenizer?.decode)throw Error('Loaded tokenizer cannot verify the context budget');
  const limit=helperContextLimit(config,tokenizer,requested), reserve=4;
  const reply=Math.min(Math.max(1,Math.floor(Number(maxNew)||48)),96,Math.max(1,Math.floor(limit/4)));
  const budget=limit-reply-reserve;
  const encode=s=>Array.from(tokenizer.encode(String(s),{add_special_tokens:true}));
  const render=x=>isChat?tokenizer.apply_chat_template(x,{tokenize:false,add_generation_prompt:true}):String(x);
  const original=render(input), before=encode(original).length;
  let bounded=isChat?input.map(m=>({...m})):String(input);
  const foldText=(value,cap)=>{
    const ids=Array.from(tokenizer.encode(String(value),{add_special_tokens:false}));
    if(ids.length<=cap)return String(value);
    const head=Math.max(0,Math.floor(cap/4)),tail=Math.max(0,cap-head);
    return (head?tokenizer.decode(ids.slice(0,head),{skip_special_tokens:true}):'')+
      '\n[Earlier context folded; full history stays on device.]\n'+
      (tail?tokenizer.decode(ids.slice(-tail),{skip_special_tokens:true}):'');
  };
  // Preserve the current request / assistant suffix. For chat models,
  // preserve roles and tokenizer-owned template, then remove older history
  // and shorten the system context before touching the last user message.
  if(before>budget&&isChat){
    if(!Array.isArray(bounded)||!bounded.length)throw Error('Empty helper chat');
    while(bounded.length>2&&encode(render(bounded)).length>budget){
      const i=bounded[0].role==='system'?1:0;bounded.splice(i,1);
    }
    for(let j=0;j<16&&encode(render(bounded)).length>budget;j++){
      const i=bounded.length>1&&bounded[0].role==='system'&&bounded[0].content.length>128?0:bounded.length-1;
      const old=String(bounded[i].content||'');
      const n=tokenizer.encode(old,{add_special_tokens:false}).length;
      const excess=encode(render(bounded)).length-budget;
      const cap=Math.max(0,n-Math.max(excess+12,Math.ceil(n/4)));
      bounded[i].content=cap>16?foldText(old,cap):'';
    }
  } else if(before>budget){
    let cap=budget-24;
    for(let j=0;j<16;j++){
      bounded=foldText(original,Math.max(0,cap));
      if(encode(render(bounded)).length<=budget)break;
      cap-=Math.max(8,encode(render(bounded)).length-budget+8);
    }
  }
  const inputTokens=encode(render(bounded)).length;
  if(inputTokens<1||inputTokens+reply+reserve>limit)throw Error('Helper context cannot safely fit its verified token budget; shorten the message');
  return {input:bounded,maxNew:reply,receipt:{schema:'zeref-helper-token-budget/v1',contextLimit:limit,inputTokensBefore:before,inputTokens,replyTokenCap:reply,reservedTokens:reserve,folded:inputTokens<before,historyDeleted:0}};
}

// Only the non-native teacher gets this bounded retry. A sampled empty
// generation is receipted and never replaced with invented words.
export async function decodeTeacherBounded(generate,extract,greedy){
  let text=extract(await generate(greedy)),attempts=1;
  const emptyFirst=!text.trim();
  if(emptyFirst&&!greedy){attempts++;text=extract(await generate(true));}
  return {text,teacherDecode:{attempts,emptyFirst,emptyFinal:!text.trim(),retryMode:attempts===2?'greedy':'none'}};
}
