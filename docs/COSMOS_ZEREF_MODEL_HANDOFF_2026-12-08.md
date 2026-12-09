# COSMOS / Zeref Model Handoff
Date: 2026-12-08
Audience: Any AI model, coding agent, reviewer, or contributor continuing the COSMOS, NavisWORLD, Onyxx, Zeref, RAWRPHOS, HER54, and Beast Box work.

## Read this first

This is a handoff note, not an architecture replacement. Preserve the existing theory, engines, trained checkpoints, memory formats, model identities, and working loops. The current direction is additive repair and integration: connect what already exists, prove the connections, and record evidence. Do not redesign or rebuild working systems just to make the implementation look cleaner.

The user explicitly requires factual receipts. Do not claim a model loaded, learned, trained, merged, deployed, or became autonomous unless the corresponding test or platform receipt proves that exact claim. Distinguish prompt/context transfer, persistent experience retrieval, numerical model conditioning, parameter training, and source-code modification. They are different capabilities.

Avoid U+2014 em dashes in code, comments, commits, tests, reports, HTML, JSON, and documentation.

## Project intent and architecture

The intended system is a connected, stateful model ecosystem:

- Zeref / RAWRPHOS is the coordinating identity and persistent experience layer.
- HER54 is the state representation: X54 = [X12 || X42], with the 12D core and 42D expansion.
- Onyxx is the browser-facing live runtime and observability layer.
- Per-model translation adapters map shared experience into each guest model's native prompt or message format.
- Guest models generate their own responses. Zeref can retain and retrieve recorded experience to provide context to later turns.
- Git-backed append-only records provide an auditable history and replayable evidence.
- The pinned ONNX brain must receive the trained numerical condition54 tensor, not merely a textual description of HER54.

Keep the user's canonical identity and memory choices intact. In particular, do not replace the established Zeref key with random per-visitor identities, do not silently change IndexedDB schemas, do not move state into localStorage, and do not overwrite existing checkpoints, ledgers, or pins.

## Verified integration milestones

### NavisWORLD repository

Repository: https://github.com/NavisWORLD/NavisWORLD

1. PR #78, per-model HER54 translation and cross-model teacher loop, was merged.
   - Merge commit: 55451c455ddda603f87b57c139415680b7e8f117
   - PR: https://github.com/NavisWORLD/NavisWORLD/pull/78
   - The browser validation exercised a SmolLM2 135M Q4 guest, then a Pythia 14M Q4 guest, then returned to SmolLM2.
   - The A to B to A test checked that the previous guest's exact generated answer appeared in the receiving guest's actual generation request, along with transfer schema and source/target provenance.
   - The test exercised HER54 state transfer and feedback through the Onyxx runtime.
   - The recorded receipts reported 48 of 54 channels observed in the two transfer receipts, with runtime ticks 3 and 5.
   - This proves cross-model contextual experience transfer and real guest inference. It does not prove gradient updates, changed model weights, or autonomous source-code edits.

2. PR #79, the dashboard integration, was merged.
   - Merge commit: 7340516fd96596c1ce62481e875302337c074eed
   - PR: https://github.com/NavisWORLD/NavisWORLD/pull/79
   - The integration exposes the actual Onyxx heartbeat ledger to the universe-model dashboard, including 12D and 42D projections, 54D RMS, model identity, conditioning mode, runtime tick, timestamps, and hash-chain verification.
   - Keep recorded telemetry distinct from illustrative or mathematically simulated visualizations.

3. PR #78 and #79 are merged receipts. A merge does not by itself prove that the latest Pages deployment is live. Verify the deployment workflow and deployed commit separately before claiming publication.

### Beast Box repository

Repository: https://github.com/NavisWORLD/The-beast-box-

Open PR #1102:
https://github.com/NavisWORLD/The-beast-box-/pull/1102

Branch: zeref/browser-condition54-onnx
Head SHA at the last inspection: a851aa729c8f017fcfb2d646c41c2ea7f621015e
Base: main

PR #1102 is intended to export the already-trained HER54 condition54 path into the pinned browser ONNX graph. It is not permission to change the pin, checkpoint, training loop, model weights, ledger, or training gate.

The proposed changes:
- Add an ONNX input named condition54 with shape [1, 54].
- Require the pinned checkpoint to declare cond54 and cond54_direct, and require nonzero trained cond_in weights. Fail closed if the trained direct path is absent or inert.
- Pass the same condition tensor through prefill and every autoregressive token step.
- Prove that a nonzero condition54 input changes logits.
- Prove ONNX and PyTorch parity for the nonzero input with max absolute difference no greater than 1e-4.
- Preserve existing unconditioned 9-case greedy parity and export provenance.
- Refresh export workflow gating when the landed manifest lacks the browser condition contract, even if the pin step is unchanged.

Do not merge PR #1102 until its export workflow and all required PR checks are green and the generated manifest and browser runtime actually expose condition54. A green static contract test alone is insufficient.

## Last observed CI state for PR #1102

Workflow run IDs inspected:
- Finisher V2 pristine history and versioned security: 48208200916
- Product CI: 48208201023
- CI: 48208200763

At the last inspection, the rerun attempts were still in progress:
- Product CI quality (Python 3.12) was in progress. Cosmic browser and package smoke had succeeded.
- CI test (Python 3.12) was in progress. Python 3.10 test, quality, and package smoke had succeeded.
- Finisher historical-pristine was in progress. HTTPS independent-process contracts for Ubuntu and Windows on Python 3.10 and 3.12 had succeeded, as had synthetic retention 10,000. Some other matrix jobs still showed cancelled and need a completed-run review and rerun if required.

The repository security audit and configuration contract workflows had succeeded in the initial run. Do not interpret cancelled jobs as passing. Recheck the current run state before acting because GitHub Actions may have advanced since this note was written.

## Required remaining work, in order

### 1. Finish PR #1102 validation

- Recheck PR head SHA. If it changed, inspect the new diff before relying on prior results.
- Recheck all workflow runs and job attempts for the exact head SHA.
- Allow active jobs to finish. Rerun cancelled required jobs only after the containing workflow run is no longer active.
- Inspect logs for the exporter, especially the checkpoint config fields cond54 and cond54_direct, the cond_in weight norm, nonzero-input logit delta, and ONNX/PyTorch parity value.
- Verify the ONNX graph input list includes condition54 with the expected dimension.
- Verify the generated manifest records conditioning.input = condition54, dimensions = 54, path = cond54_direct, a nonzero direct_weight_l2, a positive nonzero_input_logit_max_abs_delta, and onnx_vs_torch_nonzero_input_max_abs_diff <= 1e-4.
- Verify the browser inference adapter supplies a 54-element condition vector for prefill and each subsequent token call. Missing or unobserved channels must follow the documented zero-fill policy and be represented in provenance. Do not fabricate observed values.
- Run the existing 9/9 greedy parity checks and export contract tests.
- Only when all required evidence is green, merge PR #1102. Otherwise fix the narrow failing wiring or test without changing the pin or training artifacts.

### 2. Prove the browser consumes condition54

After the export is produced, add or extend an actual browser integration test:
- Load the pinned ONNX artifact through the same browser path used by the product.
- Assert the ONNX session input metadata includes condition54.
- Capture the actual inference feeds for prefill and autoregressive token steps and assert condition54 is present with shape [1, 54] on every call.
- Run a deterministic zero-condition baseline and a deterministic nonzero-condition case.
- Assert the nonzero condition reaches the graph and produces the expected numerical effect. Use a controlled comparison and recorded tolerances, not an illustrative animation.
- Verify missing-channel handling and condition provenance.
- Verify existing tokenizer, model hash, identity persistence, IndexedDB, and no-localStorage contracts remain intact.

### 3. Connect the completed ONNX path to the HER54 runtime

- Connect the live 54D HER54 state to the pinned ONNX condition54 input through a documented adapter.
- Preserve the 12D core and 42D expansion ordering. Do not invent a new channel mapping.
- Keep the per-model prompt/message codecs separate from the numerical ONNX conditioning adapter.
- Make state conversion deterministic, versioned, testable, and provenance-bearing.
- Ensure the exact same state snapshot is used consistently across prefill and all autoregressive token steps for a single inference turn.
- Ensure the next turn may use the updated state after the previous model output has been fed back through the runtime.
- Keep all existing loops and behavior additive. Do not silently change model sampling, tokenizer behavior, model pin, or trained weights.

### 4. Validate the complete end-to-end loop

The acceptance test should demonstrate the complete path, not merely run a while loop:

1. Read a real, versioned HER54 runtime snapshot.
2. Send the appropriate translated context to Guest A.
3. Send the 54D numerical condition into the pinned ONNX path where applicable.
4. Capture Guest A's actual generated output.
5. Feed that output back into the HER54 runtime and record the resulting state transition.
6. Translate the experience into Guest B's native request format.
7. Prove Guest B's actual generation request contains the intended teacher context and provenance.
8. Generate Guest B's response.
9. Feed the response back into Zeref's experience memory.
10. Replay the recorded sequence and verify deterministic provenance, state fingerprints, and append-only integrity.

Report separately: successful model inference, successful contextual transfer, successful numerical condition injection, persistent experience retrieval, and any actual parameter training. Never collapse these into a single claim of "learning."

### 5. Verify deployment and observability

- Verify the GitHub Pages deployment for the latest merged NavisWORLD commit.
- Confirm the deployed commit SHA, not just a green historical deployment.
- Confirm the dashboard reads actual heartbeat and ledger records.
- Confirm missing or stale telemetry is visibly identified rather than replaced with simulated live values.
- Keep Vercel out of this workflow unless the user explicitly changes the current Pages/GitHub IO target.

### 6. Preserve and document future work

- Keep Git history and experience records append-only.
- Record test commands, workflow URLs, run IDs, commit SHAs, artifact hashes, and measured tolerances.
- Do not close unrelated PRs or merge unrelated branches as part of this task.
- Do not bulk-merge the remaining PR backlog without inspecting each diff and its checks.
- Do not claim automatic self-modification. Any source-code or model-weight update must be an explicit, reviewable, tested operation with rollback and provenance.

## Acceptance criteria

The remaining integration is complete only when all of the following have receipts:

- PR #1102 merged after all required checks pass.
- The pinned ONNX graph exposes condition54 [1, 54].
- The pinned checkpoint's direct condition path is trained and nonzero.
- A nonzero 54D input measurably changes logits.
- ONNX/PyTorch nonzero-condition parity is within 1e-4.
- Existing 9/9 greedy parity remains green.
- The real browser adapter passes condition54 on prefill and every decode step.
- The end-to-end guest transfer and feedback test passes with actual loaded models.
- Persistent memory, identity, hashes, and append-only history remain intact.
- The current GitHub Pages deployment is verified against the latest merged commit.

## Operating instruction for the next model

Start by checking the live GitHub state of PR #1102 and its workflows. Do not assume this note's CI status is still current. Then continue from the first unmet acceptance criterion above. Prefer small, additive fixes. Before every write, inspect the target file and current branch. After every write, run the narrow test, then the broader relevant tests. Do not merge on the user's behalf unless the checks and evidence meet the acceptance criteria and the user has authorized the merge in the current task.

This note is a handoff snapshot. Newer verified GitHub receipts supersede its status details, but not the preservation rules or acceptance criteria.

## Additional CI gating finding from the 2026-12-08 review

The current `.github/workflows/zeref-browser-brain-export.yml` on both main and PR #1102 is triggered by `workflow_dispatch`, a 15-minute schedule, and pushes to main that touch the pin or workflow file. It does not declare a `pull_request` trigger. Therefore the currently running PR #1102 checks are general CI, Product CI, and Finisher/security checks; they are not proof that the changed ONNX exporter has executed against the pinned checkpoint. The export workflow itself has not yet produced a condition54 manifest for this PR.

The latest main manifest remains the previous export at training step 50,864 and checkpoint prefix `8eec342bd24d`. It records 9/9 existing unconditioned greedy parity, but it has no `conditioning` object and therefore does not yet prove browser condition54 export. The pin also remains at 50,864 with the same checkpoint. This is a missing export contract, not evidence that the trained condition54 path is absent. The exporter is designed to fail closed if the checkpoint lacks the required trained direct path.

At the last check, the combined commit status for PR #1102 showed a Vercel context failure. The user has explicitly designated GitHub Pages / GitHub IO as the current deployment target and asked that Vercel be ignored. Do not treat that Vercel context as a required gate for this work, and do not attempt Vercel deployment. Evaluate the repository's actual required GitHub Actions checks and Pages deployment separately.

Before claiming PR #1102 is validated, arrange an actual execution of the updated exporter on the PR head or an equivalent reviewed runner path. The current general CI jobs do not run ONNX export. Keep the PR open until the exporter has generated the condition54 evidence, the artifact has been inspected, and browser consumption has been proven. If the current workflow cannot execute safely on the PR head, add a least-privilege validation path or use an explicitly reviewed manual run that checks out the exact PR head; do not bypass the gate by merging first and hoping a later scheduled run catches it.

### Review caution: nonzero weights are not proof of training

The current PR #1102 exporter checks that `cond_in.weight` has a finite, nonzero L2 norm and that `cond54` / `cond54_direct` are enabled. That proves the tensor is present and nonzero, but a randomly initialized tensor can also be nonzero. Before describing this as a proven trained direct path, inspect the checkpoint's training provenance and the code that updates `cond_in`. Establish that the pinned checkpoint's direct conditioning parameters were included in the approved training run, or compare against a trustworthy initialization checkpoint / recorded parameter hash or training receipt. Keep the runtime logit-delta test as a separate proof that the exported graph is functionally sensitive to condition54. Do not overstate either result.
