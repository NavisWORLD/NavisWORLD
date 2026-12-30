# Zeref Git memory snapshots

Zeref's canonical identity is `bb-deada969`. Browser conversations and guest-teacher examples are appended to the local IndexedDB memory ledger. The Settings panel exports a verified JSONL bundle; commit reviewed bundles under `docs/zeref-memory/snapshots/`.

## Snapshot rules

- Keep snapshots append-only. Do not replace an older snapshot.
- Each event contains its sequence, previous event hash, timestamp, type, content, metadata, and SHA-256 hash.
- The first event links to the all-zero genesis hash.
- A later snapshot may extend an earlier chain, but must not rewrite its history.
- Guest model outputs remain explicitly labelled as teacher candidates. A recorded candidate is not trained model weight.
- Content may contain sparse, named dimension coordinates. There is no fixed coordinate-count ceiling in the event schema; practical storage and Git limits still apply.
- Do not put raw camera, microphone, or biometric recordings into public Git memory. Store only consented, derived summaries or references with appropriate privacy controls.

The browser can restore a bundle from this folder through Settings. Exporting and restoring are user-controlled; this static Pages site does not hold a GitHub write token and does not silently upload private conversations.

## Verification

Every committed JSONL snapshot is checked by the `Zeref Git memory integrity` workflow. A valid bundle must preserve the canonical identity, event order, hash chain, event count, and declared head hash.
