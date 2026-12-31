import json,unittest,tempfile,hashlib
from pathlib import Path
from verify_hf_split_place import load,verify,HF_REV,HF_SHA,sh
class Tests(unittest.TestCase):
 def test_exact_release_only(self):
  with tempfile.TemporaryDirectory() as d:
   root=Path(d);pin=root/'pin';base=root/'base';release=root/'release';release.mkdir()
   sha='a'*64;p={'checkpoint_sha256':sha,'training_steps':60464};pin.write_text(json.dumps(p))
   b={'provenance':p,'onnx':{'sha256':'b'*64},'tokenizer':{'sha256':'c'*64},'dims':{}}
   base.write_text(json.dumps(b));worker='d'*40
   proof={'checkpoint':sha,'workerRevision':worker,'guestIsolation':True,'realmTeardown':True,'stagedTransfer':True,'durableWrites':0,'productionRouted':False,'results':[{'selectedTokensEvaluated':4}]*2,'core':{'scratchEqual':True,'initialUnchanged':True}}
   pb=json.dumps(proof).encode();(release/'worker-proof.json').write_bytes(pb)
   graphs={};agg=b''
   for name in ['pre','pass','post']:
    raw=name.encode();agg+=raw;fn=f'hf-{name}.onnx.part00';(release/fn).write_bytes(raw)
    graphs[name]={'bytes':len(raw),'sha256':sh(raw),'chunks':[{'file':fn,'bytes':len(raw),'sha256':sh(raw)}]}
   m={'schema':'zeref-hf-split-release/v1',**p,'release_tag':'zeref-hf-split-60464-'+sha[:12],'tokenizer_sha256':'c'*64,'monolithic_onnx_sha256':'b'*64,'dims':{},'hf_source_revision':HF_REV,'hf_source_sha256':HF_SHA,'mode':'hard','passes':4,'tau':.9,'production_routed':False,'graphs':graphs,'aggregate':{'bytes':len(agg),'sha256':sh(agg),'order':['pre','pass','post']},'proof':{'worker_file':'worker-proof.json','worker_sha256':sh(pb),'worker_cases':2,'worker_selected_tokens_evaluated':8,'guest_isolated':True,'terminal_core_verified':True,'staged_worker_transfer':True,'physical_iphone_verified':False,'durable_writes':0},'worker_revision':worker}
   man=release/'manifest.json';man.write_text(json.dumps(m));self.assertEqual(verify(release,man,pin,base)[0],m)
   (release/'hf-pre.onnx.part00').write_bytes(b'bad')
   with self.assertRaises(ValueError):verify(release,man,pin,base)
   pin.write_text(json.dumps({'checkpoint_sha256':'f'*64,'training_steps':60464}))
   with self.assertRaises(ValueError):load(man,pin,base)
if __name__=='__main__':unittest.main()
