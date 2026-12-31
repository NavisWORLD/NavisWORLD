import json, os, time, hashlib
from pathlib import Path
import torch
from rawrphos.inference.engine import Engine
from rawrphos.architecture.generation import generate
os.environ['RAWRPHOS_KIT_LAYERS']='1'
data=json.loads(Path('wasm-rows.json').read_text())
ckpt=data['checkpoint']
assert ckpt=='e7350f7288c0031cadbba1b56e5e461fdc787c2405789a7b32710a864cfdf069'
e=Engine('checkpoint/accepted-checkpoint',max_new_tokens=256,threads=4,expected_sha256=ckpt)
print('engine',e.info(),flush=True)
for row in data['rows']:
    prompt='\n'.join(f"{x['role']}: {x['content']}" for x in row['serving_messages'])+'\nassistant:'
    p=e.tokenizer.encode(prompt,add_bos=True)
    assert p==row['serving_ids'],row['text']
    ts=time.perf_counter()
    ids=[t for t,_ in generate(e.model,torch.tensor([p]),max_new_tokens=64,temperature=0,top_k=min(40,e.tokenizer.vocab_size),eos_token_id=e.tokenizer.eos_id,repetition_penalty=Engine.REPETITION_PENALTY,no_repeat_ngram=Engine.NO_REPEAT_NGRAM)]
    row['native_ids']=ids
    row['native_reply']=e.tokenizer.decode(ids)
    row['same_native_wasm']=ids==row['wasm_ids'] and row['native_reply']==row['wasm_reply']
    row['native_seconds']=time.perf_counter()-ts
    print(row['text'][:45],row['same_native_wasm'],row['native_reply'],flush=True)
data['native_runtime']={'torch':torch.__version__,'checkpoint_sha256':e.metadata['checkpoint_sha256'],'parameter_count':e.model.parameter_count(),'source_commit':'456ad68e893dc36c988b6f48ba9fb9e13ebd1d63','pages_commit':'ea6f74a4a8a920ced54576ae781f97b4c4c2d864','release_asset_sha256':'c05e70ebaae6fea1989a0a884702ee334391804c138bac9c3cdbf908d412d65b','durable_writes':0}
data['matched_count']=sum(r['same_native_wasm'] for r in data['rows'])
Path('current-reference-c132.json').write_text(json.dumps(data,ensure_ascii=False,indent=1)+'\n')
print('MATCH',data['matched_count'],data['count'])
assert data['matched_count']==data['count']
