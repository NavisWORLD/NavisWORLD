"""Verify optional HF split release against the exact canonical model and pin."""
import argparse,hashlib,json,re
from pathlib import Path
HEX=re.compile(r'^[0-9a-f]{64}$');LIMIT=32*1024*1024
HF_REV='3347ba877d70f90deb4921e9f8858462ba6eb79f'
HF_SHA='09736aaa6daeb5f4d775dc888f6ace70b356935860ac08a473da3dfbeb76cd35'
def sh(b):return hashlib.sha256(b).hexdigest()
def load(man,pin,base):
    m=json.loads(Path(man).read_text());p=json.loads(Path(pin).read_text());b=json.loads(Path(base).read_text());sha=p['checkpoint_sha256'];step=p['training_steps']
    if not HEX.fullmatch(sha) or m.get('schema')!='zeref-hf-split-release/v1' or m.get('checkpoint_sha256')!=sha or m.get('training_steps')!=step or b['provenance']['checkpoint_sha256']!=sha or b['provenance']['training_steps']!=step:raise ValueError('split pin mismatch')
    if m.get('release_tag')!=f'zeref-hf-split-{step}-{sha[:12]}' or m.get('tokenizer_sha256')!=b['tokenizer']['sha256'] or m.get('monolithic_onnx_sha256')!=b['onnx']['sha256'] or m.get('dims')!=b['dims'] or m.get('hf_source_revision')!=HF_REV or m.get('hf_source_sha256')!=HF_SHA or m.get('mode')!='hard' or m.get('passes')!=4 or m.get('tau')!=.9 or m.get('production_routed') is not False:raise ValueError('split identity mismatch')
    if set(m['graphs'])!={'pre','pass','post'} or m['aggregate']['order']!=['pre','pass','post']:raise ValueError('split graph inventory')
    proof=m['proof']
    if proof['worker_file']!='worker-proof.json' or not HEX.fullmatch(proof['worker_sha256']) or proof['worker_cases']!=2 or proof['worker_selected_tokens_evaluated']!=8 or proof['guest_isolated'] is not True or proof['terminal_core_verified'] is not True or proof['staged_worker_transfer'] is not True or proof['physical_iphone_verified'] is not False or proof['durable_writes']!=0:raise ValueError('split worker proof')
    names=['manifest.json','worker-proof.json'];total=0
    for n in m['aggregate']['order']:
      g=m['graphs'][n];size=0
      if not HEX.fullmatch(g['sha256']) or not isinstance(g['chunks'],list) or not 1<=len(g['chunks'])<=32:raise ValueError('graph manifest')
      for i,c in enumerate(g['chunks']):
        fn=f'hf-{n}.onnx.part{i:02d}'
        if c['file']!=fn or not HEX.fullmatch(c['sha256']) or type(c['bytes']) is not int or not 0<c['bytes']<=LIMIT:raise ValueError('chunk manifest')
        names.append(fn);size+=c['bytes']
      if size!=g['bytes']:raise ValueError('graph bytes')
      total+=size
    if total!=m['aggregate']['bytes'] or not HEX.fullmatch(m['aggregate']['sha256']):raise ValueError('aggregate manifest')
    return m,names
def verify(root,man,pin,base):
    root=Path(root);m,names=load(man,pin,base)
    if (root/'manifest.json').read_bytes()!=Path(man).read_bytes():raise ValueError('manifest changed')
    pb=(root/'worker-proof.json').read_bytes();proof=json.loads(pb)
    if sh(pb)!=m['proof']['worker_sha256'] or proof['checkpoint']!=m['checkpoint_sha256'] or proof['workerRevision']!=m['worker_revision'] or not proof['guestIsolation'] or not proof['realmTeardown'] or not proof['stagedTransfer'] or proof['durableWrites']!=0 or proof['productionRouted'] is not False or len(proof['results'])!=2 or sum(x['selectedTokensEvaluated'] for x in proof['results'])!=8 or not proof['core']['scratchEqual'] or not proof['core']['initialUnchanged']:raise ValueError('worker proof bytes')
    agg=hashlib.sha256()
    for n in m['aggregate']['order']:
      g=m['graphs'][n];h=hashlib.sha256()
      for c in g['chunks']:
        data=(root/c['file']).read_bytes()
        if len(data)!=c['bytes'] or sh(data)!=c['sha256']:raise ValueError('chunk SHA '+c['file'])
        h.update(data);agg.update(data)
      if h.hexdigest()!=g['sha256']:raise ValueError('graph SHA')
    if agg.hexdigest()!=m['aggregate']['sha256']:raise ValueError('aggregate SHA')
    return m,names
if __name__=='__main__':
    a=argparse.ArgumentParser();s=a.add_subparsers(dest='cmd',required=True)
    for cmd in ['files','verify']:
      p=s.add_parser(cmd)
      if cmd=='verify':p.add_argument('root')
      p.add_argument('manifest');p.add_argument('pin');p.add_argument('base')
    c=a.parse_args();m,names=load(c.manifest,c.pin,c.base) if c.cmd=='files' else verify(c.root,c.manifest,c.pin,c.base)
    if c.cmd=='files':print('\n'.join(names))
    else:print('Verified alternate split',m['release_tag'],m['aggregate']['sha256'])
