from pathlib import Path
import json,hashlib,tempfile
from verify_brain_place import file_list, verify
sha=lambda b:hashlib.sha256(b).hexdigest()
ckpt='a'*64

def fixture(root,n):
    parts=[bytes([i])*100 for i in range(n)]
    tok=b'{"tokenizer":"fixture"}'
    man={"provenance":{"training_steps":60144,"checkpoint_sha256":ckpt},
         "onnx":{"bytes":sum(map(len,parts)),"sha256":sha(b''.join(parts)),"chunks":[{"file":f"zeref-step.onnx.part{i:02d}","bytes":len(b),"sha256":sha(b)} for i,b in enumerate(parts)]},
         "tokenizer":{"file":"tokenizer.json","sha256":sha(tok)},"parity":{"onnxruntime_python_vs_torch_greedy":"9/9"}}
    for i,b in enumerate(parts):(root/f"zeref-step.onnx.part{i:02d}").write_bytes(b)
    (root/"tokenizer.json").write_bytes(tok)
    (root/"parity-reference.json").write_text(json.dumps({"schema":"zeref-onnx-parity-reference-v1","checkpoint_sha256":ckpt,"greedy":[{"onnx_python_ids_equal":True} for _ in range(9)]}))
    (root/"manifest.json").write_text(json.dumps(man))
    (root/"main.json").write_bytes((root/"manifest.json").read_bytes())
    return man

for n in (1,3,5,12):
    with tempfile.TemporaryDirectory() as td:
        root=Path(td);m=fixture(root,n)
        assert len(file_list(m))==n+3
        assert verify(root,root/"main.json",60144,ckpt)["chunks"]==n
        (root/f"zeref-step.onnx.part{n-1:02d}").write_bytes(b'x'*100)
        try:verify(root,root/"main.json",60144,ckpt)
        except ValueError:pass
        else:raise AssertionError("corrupt graph accepted")
        m["onnx"]["chunks"][0]["file"]="../outside"
        try:file_list(m)
        except ValueError:pass
        else:raise AssertionError("path escape accepted")
with tempfile.TemporaryDirectory() as td:
    root=Path(td);fixture(root,5)
    pr=json.loads((root/"parity-reference.json").read_text());pr["greedy"][8]["onnx_python_ids_equal"]=False;(root/"parity-reference.json").write_text(json.dumps(pr))
    try:verify(root,root/"main.json",60144,ckpt)
    except ValueError:pass
    else:raise AssertionError("failed ninth parity row accepted")
print("Placement inventory: 1, 3, 5, 12 chunks; corrupted digest, path escape, failed parity all fail closed")
