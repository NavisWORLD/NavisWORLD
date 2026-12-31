// Shadow adapter for the original compact HF loop + exact native split.
// It satisfies core.generate's normal session.run contract without writes.
// The existing dedicated worker owns all graph sessions and retained tensors.
const D=256,W=54,H=4,DH=64,F=32,L=46;
const f32=Math.fround,zero=n=>new Float32Array(n);
const dimsEqual=(a,b)=>a?.length===b.length&&a.every((n,i)=>n===b[i]);
const finite=a=>a?.every(Number.isFinite);
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const close=t=>{try{t?.dispose?.()}catch{}};
const closePass=p=>{close(p?.key);close(p?.value);close(p?.state)};
const closeLoop=a=>{for(const p of a??[])closePass(p)};
const mk=(ort,a,dims)=>new ort.Tensor('float32',a,dims);
const bound=(t,dims,type='float32')=>{if(!t||t.type!==type||!dimsEqual(t.dims,dims))throw Error('HF split tensor contract');return t;};
const names=['ids','pk','pv','ps','fast','condition62'];
const outputs=['logits','nk','nv','ns','nfast','loop46_depth','loop46_executed'];
function blank(ort){return {key:mk(ort,zero(0),[1,H,0,DH]),value:mk(ort,zero(0),[1,H,0,DH]),state:mk(ort,zero(0),[1,0,W])};}
function appendHeads(old,carry,ort){
  const p=old.dims[2],q=carry.dims[2],out=zero(H*(p+1)*DH);
  if(q!==p+1)throw Error('carry depth length mismatch');
  for(let h=0;h<H;h++){
    out.set(old.data.subarray(h*p*DH,(h+1)*p*DH),h*(p+1)*DH);
    out.set(carry.data.subarray((h*q+q-1)*DH,(h*q+q)*DH),(h*(p+1)+p)*DH);
  }
  return mk(ort,out,[1,H,p+1,DH]);
}
function carryOnly(ort,old,carry){
  const p=old.state.dims[1],q=carry.state.dims[1],state=zero((p+1)*W);
  if(q!==p+1)throw Error('carry state length mismatch');
  state.set(old.state.data);state.set(carry.state.data.subarray((q-1)*W),p*W);
  return {key:appendHeads(old.key,carry.key,ort),value:appendHeads(old.value,carry.value,ort),state:mk(ort,state,[1,p+1,W])};
}
async function runToken(ort,graph,h,s,cond,prior,mode,kmax,tau){
  const loop=[],deltas=[],lambdas=[];
  let hp=h,sp=s,executed=0,selected=kmax,survive=1,cum=0,halted=false,last=zero(D),success=false;
  try{
    for(let k=0;k<kmax;k++){
      const p=prior[k];
      if(halted){loop.push(carryOnly(ort,p,loop[k-1]));continue;}
      const pid=new ort.Tensor('int64',BigInt64Array.of(BigInt(k)),[1]);
      const mask=new ort.Tensor('bool',new Uint8Array(p.key.dims[2]+1).fill(1),[1,p.key.dims[2]+1]);
      let r;let keep=false;
      try{
        r=await graph.run({h0:h,hprev:hp,state:sp,condition62:cond,pass_id:pid,past_key:p.key,past_value:p.value,past_state:p.state,key_mask:mask});executed++;
        const q=p.key.dims[2]+1;
        bound(r.h_new,[1,1,D]);bound(r.s_new,[1,1,W]);bound(r.output_delta,[1,1,D]);bound(r.lambda,[1,1]);
        bound(r.present_key,[1,H,q,DH]);bound(r.present_value,[1,H,q,DH]);bound(r.present_state,[1,q,W]);
        const lam=r.lambda.data[0];if(!Number.isFinite(lam)||lam<0||lam>1||!finite(r.output_delta.data))throw Error('invalid HF pass');
        last=Float32Array.from(r.output_delta.data);
        if(hp!==h)close(hp);if(sp!==s)close(sp);
        hp=r.h_new;sp=r.s_new;deltas.push(last);lambdas.push(lam);
        loop.push({key:r.present_key,value:r.present_value,state:r.present_state});keep=true;
        if(mode==='hard'){
          const pk=k<kmax-1?f32(lam*survive):survive;
          if(k<kmax-1)survive=f32(survive*f32(1-lam));
          cum=f32(cum+pk);
          if(cum>=tau||k===kmax-1){halted=true;selected=k+1;}
        }
      }finally{
        close(pid);close(mask);
        if(r)for(const [name,t] of Object.entries(r))if(!keep||!['h_new','s_new','present_key','present_value','present_state'].includes(name))close(t);
      }
    }
    if(mode==='soft'){
      last=zero(D);let mass=1;
      for(let k=0;k<kmax;k++){
        const p=k<kmax-1?f32(lambdas[k]*mass):mass;
        if(k<kmax-1)mass=f32(mass*f32(1-lambdas[k]));
        for(let j=0;j<D;j++)last[j]=f32(last[j]+f32(p*deltas[k][j]));
      }
    }
    const out=zero(D);
    for(let j=0;j<D;j++)out[j]=f32(h.data[j]+last[j]);
    success=true;return {h:out,loop,executed,selected};
  }finally{
    if(hp!==h)close(hp);if(sp!==s)close(sp);
    if(!success)closeLoop(loop);
  }
}

export function createHFSplitSession(ort,graphs,{mode='hard',passes=4,tau=.9}={}){
  if(!['fixed','soft','hard'].includes(mode)||!Number.isInteger(passes)||passes<1||passes>4||!Number.isFinite(tau)||tau<=0||tau>1)throw Error('HF split mode');
  if(!graphs?.pre?.run||!graphs?.pass?.run||!graphs?.post?.run)throw Error('HF split graphs missing');
  // The worker retains actual output Tensor objects by handles. A diagnostic
  // or scratch branch uses its own pk, and thus its own loop cache.
  const scopes=new Map();
  let busy=false,released=false;
  function dropCache(pk){
    const entry=scopes.get(pk);if(entry){scopes.delete(pk);closeLoop(entry.loop);}
  }
  return {
    inputNames:names.slice(),outputNames:outputs.slice(),
    get activeCacheCount(){return scopes.size;},
    async run(inputs){
      if(released||busy)throw Error('HF split session busy or released');
      const {ids,pk,pv,ps,fast,condition62:cond}=inputs;
      const t=ids?.dims?.[1],p=pk?.dims?.[3];
      if(!Number.isInteger(t)||t<1||!Number.isInteger(p)||p<0||p+t>2048)throw Error('HF split context limit');
      bound(ids,[1,t],'int64');bound(pk,[L,1,H,p,DH]);bound(pv,[L,1,H,p,DH]);bound(ps,[L,1,p,W]);bound(fast,[1,F,F]);bound(cond,[1,62]);
      if(!finite(cond.data)||cond.data.some(x=>Math.abs(x)>1)||!finite(fast.data))throw Error('HF split input value');
      if(p>0){
        if(scopes.size>=3)throw Error('HF split cache budget: release prior branch first');
        const e=scopes.get(pk);
        if(!e||e.pv!==pv||e.ps!==ps||e.fast!==fast||!same(e.cond,cond.data))throw Error('HF split cache scope or condition mismatch');
      }else if(scopes.size>=2)throw Error('HF split cache budget: release prior branch first');
      busy=true;
      let pre,post,loop=p>0?scopes.get(pk).loop:Array.from({length:passes},()=>blank(ort)),owned=p===0,success=false;
      try{
        pre=await graphs.pre.run({ids,pk,pv,ps,condition62:cond});
        bound(pre.h0,[1,t,D]);bound(pre.s0,[1,t,W]);bound(pre.nk,[L,1,H,p+t,DH]);bound(pre.nv,[L,1,H,p+t,DH]);bound(pre.ns,[L,1,p+t,W]);
        const out=zero(t*D),depths=new Int32Array(t),counts=new Int32Array(t);
        for(let j=0;j<t;j++){
          const h=mk(ort,pre.h0.data.subarray(j*D,(j+1)*D),[1,1,D]),s=mk(ort,pre.s0.data.subarray(j*W,(j+1)*W),[1,1,W]);
          let x;
          try{x=await runToken(ort,graphs.pass,h,s,cond,loop,mode,passes,tau);}
          finally{close(h);close(s);}
          if(owned)closeLoop(loop);
          loop=x.loop;owned=true;out.set(x.h,j*D);depths[j]=x.selected;counts[j]=x.executed;
        }
        const h=mk(ort,out,[1,t,D]);try{post=await graphs.post.run({h,fast});}finally{close(h);}
        bound(post.logits,[1,4096]);bound(post.nf,[1,F,F]);
        if(!finite(post.logits.data)||!finite(post.nf.data))throw Error('HF split invalid native output');
        const rd=new ort.Tensor('int32',depths,[t]),re=new ort.Tensor('int32',counts,[t]);
        // Publish cache association only after all three graphs succeed.
        scopes.set(pre.nk,{pv:pre.nv,ps:pre.ns,fast:post.nf,cond:Float32Array.from(cond.data),loop});
        success=true;return {logits:post.logits,nk:pre.nk,nv:pre.nv,ns:pre.ns,nfast:post.nf,loop46_depth:rd,loop46_executed:re};
      }finally{
        if(pre)for(const [n,t] of Object.entries(pre))if(!success||!['nk','nv','ns'].includes(n))close(t);
        if(post&&!success)for(const t of Object.values(post))close(t);
        if(!success&&owned)closeLoop(loop);
        busy=false;
      }
    },
    dropCache,
    async release(){
      if(busy)throw Error('HF split release during active call');
      if(released)return;
      released=true;for(const pk of scopes.keys())dropCache(pk);
      for(const graph of Object.values(graphs))await graph.release?.();
    }
  };
}
