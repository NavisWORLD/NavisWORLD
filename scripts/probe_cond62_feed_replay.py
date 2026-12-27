"""Replay the verified public feed against the exact 56304 ONNX graph.

Requires Node and Python onnxruntime/numpy; no network, no writes to model,
no new hardware run. Replays at the published timestamp, not the current time.
Run: python scripts/probe_cond62_feed_replay.py
"""
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
import onnxruntime as ort

ROOT = Path(__file__).resolve().parents[1]
BRAIN = ROOT / "docs/zeref-brain"
FIXTURE = ROOT / "docs/verification/cond62-feed-replay-56304.json"

JS = """
import fs from 'node:fs';
import {evaluateSparkSignal} from './docs/zeref-brain/spark-signal.mjs';
import {evaluateStepSignal} from './docs/zeref-brain/step-signal.mjs';
import {assembleConditionVector} from './docs/zeref-brain/conditioning.mjs';
import {maskConditionVector} from './docs/zeref-brain/core.mjs';
const {meta,cycle}=JSON.parse(fs.readFileSync(process.argv[1]));
const manifest=JSON.parse(fs.readFileSync('docs/zeref-brain/manifest.json'));
const at=Date.parse(meta.generated_at_utc);
if(!cycle.chain_verified||cycle.chain_head!==meta.chain_head||cycle.tick!==meta.tick||
  cycle.chain_seq!==meta.chain_seq||cycle.world_spark.info.steps!==meta.world_spark.steps||
  Math.abs(cycle.world_spark.info.p-meta.world_spark.gain_p)>1e-9)throw Error('cycle mismatch');
const spark=evaluateSparkSignal(meta.spark_signal,{manifest,publishedAtMs:at,nowMs:at});
const step=evaluateStepSignal(meta.step_signal,{manifest,publishedAtMs:at,nowMs:at});
if(spark.status!=='fresh'||step.status!=='fresh')throw Error('snapshot not fresh at capture');
const cases={};
for(const [name,sp,st] of [['zero',null,null],['spark',spark,null],['step',null,step],['both',spark,step]]){
 const cond=assembleConditionVector({dimensions:62,her54:Array(54).fill(0),sparkEvaluation:sp,stepEvaluation:st});
 cases[name]=Array.from(maskConditionVector(cond,{dimensions:62,sparkSignal:!!sp,stepSignal:!!st}));
}
console.log(JSON.stringify(cases));
"""


def main():
    manifest = json.loads((BRAIN / "manifest.json").read_text())
    expected = json.loads(FIXTURE.read_text())["receipt"]
    assert manifest["provenance"]["checkpoint_sha256"] == expected["checkpoint"], "wrong pin"
    assert manifest["onnx"]["sha256"] == expected["onnx"], "wrong export"
    vectors = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", JS, str(FIXTURE)], cwd=ROOT, text=True))
    with tempfile.TemporaryDirectory() as tmp:
        model = Path(tmp) / "step.onnx"
        digest = hashlib.sha256()
        with model.open("wb") as out:
            for chunk in manifest["onnx"]["chunks"]:
                data = (BRAIN / chunk["file"]).read_bytes()
                assert len(data) == chunk["bytes"]
                assert hashlib.sha256(data).hexdigest() == chunk["sha256"]
                digest.update(data)
                out.write(data)
        assert digest.hexdigest() == expected["onnx"]
        options = ort.SessionOptions()
        options.intra_op_num_threads = options.inter_op_num_threads = 1
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_DISABLE_ALL
        session = ort.InferenceSession(str(model), sess_options=options,
                                       providers=["CPUExecutionProvider"])
        d = manifest["dims"]
        baseline = None
        result = {}
        for name, vector in vectors.items():
            assert len(vector) == 62
            cache = (d["n_layers"], 1, d["n_heads"], 0, d["head_dim"])
            inputs = {
                "ids": np.array([[1, 100]], dtype=np.int64),
                "pk": np.zeros(cache, np.float32),
                "pv": np.zeros(cache, np.float32),
                "ps": np.zeros((d["n_layers"], 1, 0, d["state_width"]), np.float32),
                "fast": np.zeros((1, d["hebbian_dim"], d["hebbian_dim"]), np.float32),
                "condition62": np.asarray([vector], dtype=np.float32),
            }
            output = dict(zip([i.name for i in session.get_outputs()],
                              session.run(None, inputs)))
            if name == "zero":
                baseline = output["logits"]
            delta = float(np.max(np.abs(output["logits"] - baseline)))
            result[name] = {"width": len(vector),
                            "spark_nonzero": int(np.count_nonzero(vector[18:54])),
                            "step_nonzero": int(np.count_nonzero(vector[54:62])),
                            "logit_delta_max_vs_zero": delta,
                            "fast_state_norm": float(np.linalg.norm(output["nfast"]))}
            assert np.isfinite(delta)
            if name != "zero":
                assert delta > 1e-5, "conditioning had no effect"
            for key in ("width", "spark_nonzero", "step_nonzero"):
                assert result[name][key] == expected["cases"][name][key]
        print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
