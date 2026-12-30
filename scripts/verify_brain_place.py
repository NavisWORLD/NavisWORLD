#!/usr/bin/env python3
"""Validate and stream-check the exact reviewed graph before Pages placement."""
import argparse
import hashlib
import json
import pathlib
import re

SHA = re.compile(r"[0-9a-f]{64}")


def file_list(man):
    onnx = man["onnx"]
    chunks = onnx["chunks"]
    if not isinstance(chunks, list) or not chunks or len(chunks) > 1024:
        raise ValueError("invalid chunk inventory")
    names = []
    for i, chunk in enumerate(chunks):
        name = f"zeref-step.onnx.part{i:02d}"
        if chunk["file"] != name or type(chunk["bytes"]) is not int or not 0 < chunk["bytes"] < 100_000_000 or not SHA.fullmatch(chunk["sha256"]):
            raise ValueError(f"invalid or out-of-order chunk {i}")
        names.append(name)
    if sum(c["bytes"] for c in chunks) != onnx["bytes"] or not SHA.fullmatch(onnx["sha256"]):
        raise ValueError("invalid total graph bytes or hash")
    if man["tokenizer"]["file"] != "tokenizer.json" or not SHA.fullmatch(man["tokenizer"]["sha256"]):
        raise ValueError("invalid tokenizer provenance")
    return ["manifest.json", "parity-reference.json", "tokenizer.json", *names]


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def verify(root, main_manifest, step, checkpoint):
    root = pathlib.Path(root)
    main_manifest = pathlib.Path(main_manifest)
    actual = (root / "manifest.json").read_bytes()
    require(actual == main_manifest.read_bytes(), "manifest differs from reviewed main")
    man = json.loads(actual)
    files = file_list(man)
    p = man["provenance"]
    require(p["training_steps"] == step and p["checkpoint_sha256"] == checkpoint and SHA.fullmatch(checkpoint), "manifest does not match live pin")
    require(man["parity"]["onnxruntime_python_vs_torch_greedy"] == "9/9", "manifest parity not 9/9")
    full = hashlib.sha256()
    for c in man["onnx"]["chunks"]:
        file = root / c["file"]
        digest = hashlib.sha256()
        require(file.stat().st_size == c["bytes"], f"{file.name}: size mismatch")
        with file.open("rb") as stream:
            while block := stream.read(1024*1024):
                digest.update(block)
                full.update(block)
        require(digest.hexdigest() == c["sha256"], f"{file.name}: digest mismatch")
    require(full.hexdigest() == man["onnx"]["sha256"], "aggregate ONNX digest mismatch")
    tok = hashlib.sha256((root / "tokenizer.json").read_bytes()).hexdigest()
    require(tok == man["tokenizer"]["sha256"], "tokenizer digest mismatch")
    pr = json.loads((root / "parity-reference.json").read_text())
    require(pr.get("schema") == "zeref-onnx-parity-reference-v1" and pr.get("checkpoint_sha256") == checkpoint, "parity reference checkpoint mismatch")
    require(isinstance(pr.get("greedy"), list) and len(pr["greedy"]) == 9 and all(row.get("onnx_python_ids_equal") is True for row in pr["greedy"]), "parity reference is not nine verified rows")
    return {"pin":step,"checkpoint":checkpoint,"bytes":man["onnx"]["bytes"],"chunks":len(files)-3,"onnx_sha256":full.hexdigest(),"parity":"9/9"}


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="action", required=True)
    f = sub.add_parser("files"); f.add_argument("manifest", type=pathlib.Path)
    v = sub.add_parser("verify"); v.add_argument("directory",type=pathlib.Path);v.add_argument("manifest",type=pathlib.Path);v.add_argument("step",type=int);v.add_argument("checkpoint")
    args = parser.parse_args()
    if args.action == "files":
        for f in file_list(json.loads(args.manifest.read_text())):
            print(f)
    else:
        print(json.dumps(verify(args.directory,args.manifest,args.step,args.checkpoint)))


if __name__ == "__main__":
    main()
