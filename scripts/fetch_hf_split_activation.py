"""Fetch the exact current published optional split into a disposable CI checkout."""
import json,urllib.request,urllib.error,time,sys
from pathlib import Path
from verify_hf_split_place import load,verify
root=Path('docs/zeref-brain');base=root/'manifest.json';p=json.loads(base.read_text())['provenance'];request=json.loads(Path('scripts/hf-split-activation-request.json').read_text())
required=(p['training_steps'],p['checkpoint_sha256'])==(request['training_steps'],request['checkpoint_sha256'])
pin=Path('build/hf-split-pin.json');pin.parent.mkdir(exist_ok=True);pin.write_text(json.dumps({'training_steps':p['training_steps'],'checkpoint_sha256':p['checkpoint_sha256']}))
tag=f"zeref-hf-split-{p['training_steps']}-{p['checkpoint_sha256'][:12]}";url='https://github.com/NavisWORLD/The-beast-box-/releases/download/'+tag+'/'
def get(path):
    for delay in [0,2,5,10,20]:
        if delay:time.sleep(delay)
        try:
            with urllib.request.urlopen(url+path,timeout=120) as r:return r.read()
        except urllib.error.HTTPError as e:
            if e.code==404:raise
            if e.code!=429 and e.code<500:raise
            error=e
        except urllib.error.URLError as e:error=e
    raise error
try:raw=get('manifest.json')
except urllib.error.HTTPError as e:
    if e.code==404 and not required:
        print('No alternate release for newer pin; normal route remains enabled.');sys.exit(0)
    raise
out=root/'hf-split';out.mkdir(exist_ok=True)
man=Path('build/hf-split-manifest.json');man.write_bytes(raw)
m,names=load(man,pin,base)
for n in names:
    (out/n).write_bytes(raw if n=='manifest.json' else get(n))
verify(out,man,pin,base)
Path('build/hf-split-activation-ready').write_text(tag+'\n')
print('Verified alternate release for actual Talk activation',tag)
