# Teacher-conditioned fast-state retention and prefill attenuation
Research and architecture: Cory Shane Davis, Cosmic Synapse Theory.

## Matched actual pin experiment
Executed the public pinned 60,144 native 46-layer 49,994,832-parameter ONNX in Node ONNX Runtime WASM. Exact SHA-256 of each chunk and aggregate are checked; the header of the JSONL records the checkpoint, tokenizer and input hashes. Run `node scripts/test_cloud_teacher_causal_actual.mjs` against the 60,144 manifest and chunks. This is a small deterministic synthetic experiment on six deliberately invented flag-color associations, not a broad language evaluation. No actual cloud service request, user material, native teacher-voice substitution, browser storage, model checkpoint mutation, or durable write occurred.

Each case starts from the same zero 32×32 fast matrix and all-zero offline condition vector. The question, authentic/shuffled teacher note framing and greedy native decoding are matched; only the suggestion's color changes, with a no-note control. The candidate framing is the one used by the cloud teacher entry point. The actual graph evaluates the final selected token exactly once for the first shadow turn. The resulting fast matrix is then carried into an identical teacher-free second prompt, with no transcript or teacher material. This is immediate independent recall, not delayed clinical or human memory. Raw JSONL SHA-256: `6cd2361dbb01f33812cf8d7f7ad2011dd4d8880481ed5cedede888e3c77f3c85`. Every utterance is preserved verbatim in the JSONL; scoring checks color word occurrence, not fluency. The target-first-token rank is from the native tokenizer and post-rule greedy logit array, not necessarily a whole word.

| Arm | Exact word, assisted turn | Exact word, teacher-free next turn | Mean first-target-token rank, assisted | Mean rank, teacher-free |
|---|---:|---:|---:|---:|
| Authentic | 0/6 | 0/6 | 543.83 | 915.67 |
| Shuffled | 0/6 | 0/6 | 597.00 | 915.67 |
| No note | 0/6 | 0/6 | 741.50 | 915.67 |

- All 12 authentic/shuffled teacher notes survived native prompt allocation.
- All 18 initial-to-final applied fast-state norms were approximately one (Frobenius cap 1; pre-cap intended displacement is not exported). Authentic versus shuffled matrix L2 separation before the next turn ranged 0.03435 to 1.06184. This verifies differences in the real bounded fast-state outputs, not acquired knowledge.
- Teacher-free generated token sequences were identical across all three arms in every case (6/6), with maximum first-logit difference across authentic vs either control 0.00044346.
- Isolate prefill lengths on the same readout prompt: at one graph position the authentic-vs-shuffled logit difference reached 0.01125–0.30755 maximum across vocabulary. By full 19–20 position ordinary prefill it fell to 0.00001240–0.00027990. The final prefill matrix difference is only 0.0097%–0.0887% of the original separation (99.91%–99.99% attenuation). This is measured contraction during this pin's actual read path, not a global theorem.

## Shadow correction tested and rejected for production
Split the identical prefill into prefix and final position. The ordinary split control matched native teacher-free token sequences in 6/6 cases. In a scratch candidate only, supply the preceding turn's fast matrix again for the final prefill position (KV and HER54 cache come from the same prefix; no extra positions or durable commits). This preserves a stronger causal logit difference 0.001625–1.40135, but all three arms still produce identical token sequences within every case and 0/6 correct answers. Authentic mean target-first-token rank 691.5, shuffled 682.17, zero 711.33. Strong causal variation alone does not solve semantic retention.

The evidence isolates two different gaps: prefill attenuates an existing bounded fast-state distinction, and recovering the causal read signal does not produce reliable binding without a trained read/acquisition objective. Do not route the scratch late read into production. Prior explicit support-state phase-memory research remains separate, typed owner-only, and not independent recall. Next candidate is a matched train-only binding objective that explicitly rewards correct teacher-free readout under interference while preserving ordinary language, identity, guest isolation and checkpoint/browser parity.

The production cloud candidate remains candidate_not_trained. Neither this experiment nor the local face preview asserts general learning, consciousness, human emotion or live quantum behavior.
