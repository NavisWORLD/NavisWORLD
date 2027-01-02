# CST cooperative teacher feedback: recovered design and bounded port

Research/architecture: Cory Shane Davis, NavisWORLD.

## First-hand historical sources

Exact public source revision `c8219c3f27bf8f1319a687d6b22b29ca29c8fde0` of [The Cosmic Davis 12D Hebbian Transformer v4.2](https://github.com/NavisWORLD/The-Cosmic-Davis-12D-Hebbian-Transformer-ver.4.2/tree/c8219c3f27bf8f1319a687d6b22b29ca29c8fde0):

- [SwarmLearningEngine, 7-stage cycle](https://github.com/NavisWORLD/The-Cosmic-Davis-12D-Hebbian-Transformer-ver.4.2/blob/c8219c3f27bf8f1319a687d6b22b29ca29c8fde0/cosmos/web/server.py#L1255-L1597): concept buffer, archival/graph/episodic/semantic memory, fitness, P2P summary and consolidation after ten interactions.
- [Multi-model orchestration and synthesis](https://github.com/NavisWORLD/The-Cosmic-Davis-12D-Hebbian-Transformer-ver.4.2/blob/c8219c3f27bf8f1319a687d6b22b29ca29c8fde0/cosmos/web/cosmosynapse/engine/cosmos_swarm_orchestrator.py#L316-L737): fan-out, attributed contributions, per-participant and cooperative rewards; response length and placeholder phase were proxies, not validated semantic accuracy.
- [Idle turn-taking](https://github.com/NavisWORLD/The-Cosmic-Davis-12D-Hebbian-Transformer-ver.4.2/blob/c8219c3f27bf8f1319a687d6b22b29ca29c8fde0/cosmos/web/server.py#L2643-L2730): one speaker at a time, human priority, bounded recent context.
- [Old synthesis fallback](https://github.com/NavisWORLD/The-Cosmic-Davis-12D-Hebbian-Transformer-ver.4.2/blob/c8219c3f27bf8f1319a687d6b22b29ca29c8fde0/cosmos/web/cosmosynapse/engine/cosmos_swarm_orchestrator.py#L739-L760): native backend if loaded, otherwise Ollama larger models. [Regular swarm chat](https://github.com/NavisWORLD/The-Cosmic-Davis-12D-Hebbian-Transformer-ver.4.2/blob/c8219c3f27bf8f1319a687d6b22b29ca29c8fde0/cosmos/web/server.py#L3439-L3447) used a common primary model with multiple personas; [default Qwen3:8B](https://github.com/NavisWORLD/The-Cosmic-Davis-12D-Hebbian-Transformer-ver.4.2/blob/c8219c3f27bf8f1319a687d6b22b29ca29c8fde0/cosmos/web/server.py#L626). Fluency is not proof which backend generated a particular historical reply.

## Current Zeref mapping

The current loop remains sense -> compute -> act -> learn -> retain -> sense. Teacher candidates stay `TEACHER_NOT_BEAST_VOICE`; the pinned native mouth remains the only speaker.

The local ledger, folded continuity, HER54/cond62, fast weights, autonomous study, CST Memory Garden and normal 006 training already exist. Previously, the optional teacher study selector could use only the latest successfully saved study's delivery/screening outcome as a one-use feedback proxy. It could not measure whether the delivered teacher clue appeared in the native answer or carry a bounded multi-turn cooperative feedback history.

This port uses the existing opted-in local teacher study mode. It checks the verified ledger window, ties public educational clue and native reply to their exact committed turn and checkpoint, measures only non-question lexical overlap locally, and appends one DERIVED receipt with at most ten recent distinct same-model/same-pin samples. No additional network calls; no second model resident; no camera/audio/face/bio, private sensor, follow-up or raw conversation shared or stored in the cooperative receipt. The existing study/rest policy receives bounded practice pressure, not a veto. Samples are local and never automatically admitted to shared training.

Controlled fixture: study probability without new feedback 0.7109495026250039; with zero informative overlap 0.8670357598021706. This is choice-policy behavior, not semantic accuracy, native recall or trained weights.

Not restored: old unrestricted persona self-modification, unconsented P2P transmission, unlabeled fallback speaking, or new hardware jobs. Multiple independent teacher consultation and verified cooperative semantic adjudication remain separate work: each provider needs explicit authorization; each lesson needs proper provenance and controlled native acquisition/retention measurement.
