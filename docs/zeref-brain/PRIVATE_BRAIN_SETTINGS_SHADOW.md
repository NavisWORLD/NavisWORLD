# Private brain Settings, shadow only

Research and architecture: Cory Shane Davis, Cosmic Synapse Theory / NavisWORLD.

The existing local experience ledger remains the sole local memory authority. This additive
unmounted controller prepares an optional owner-private cloud backup against the BEAST
[#1673](https://github.com/NavisWORLD/The-beast-box-/pull/1673) contract: explicit cloud consent
issues a server-generated, owner-scoped capability automatically. Azure storage credentials
never enter the page, a URL, a user field, or a client response. The capability is stored only
in browser storage and never included in status text. No user key entry. The UI has no
endpoint input. The live factory deliberately throws PRIVATE_BRIDGE_NOT_DEPLOYED.

The synthetic fixture supports session issuance/readback, explicit verified sync, pause,
explicit verified restore, and explicit revoke/delete. It uses the canonical
git-memory.mjs head check, export, hash-chain verifier, and append-only importer. No new
IndexedDB store, duplicate memory authority, or replacement weights. Current server caps are
256 KiB / 1,024 events; an oversized local ledger stays local without truncation. Remote
write/readback must agree with the exact local SHA-256 head and sequence. Restore verifies
remote bytes and the canonical chain and calls the original prefix-only import; conflicts fail
closed. Pause changes a shared generation, preventing subsequent queued upload after a
pause from another controller. A request already sent cannot be recalled; remote revoke is
explicit and must confirm active-record absence (not provider-managed soft-delete backups).
Failed deletion retains the credential so the owner can retry. Local data remains untouched.

Before production activation:

- First merge and verify the backend disposable Azure proof and isolated deployed Worker,
  with server-side secrets, owner isolation, rate limits, readback and erasure. No secret
  transfer workaround. The endpoint must be pinned to the exact independently verified
  Worker origin, not user-configurable.
- Real app integration must supply a cross-tab owner lock and a separate app-wide local
  writer-quiescence gate for restore; unavailable locks fail closed. Existing local deletion
  must not discard an active remote capability without clear user notice and choice to
  revoke/delete remotely first. Existing consent controls remain separate from public
  training, sensor sharing, and teacher assistance.
- Explicit opt-in belongs to each browser, not the owner's Azure key. The backed up ledger
  can include private conversations, teacher lesson candidates and numeric receipts; show
  scope before upload. Raw inline media is rejected. A local copy of private owner capability
  loss (e.g. browser storage reset) may make cloud restore/delete inaccessible; provide
  reviewed recovery design, and local export before removal.
- No automatic backup scheduling until a separate consent/rate-limit/abort and delegation
  design is proven; no public publication, no background network or inference from this
  module. Native model state/fast weights are not part of this ledger backup.

Test with pinned synthetic IndexedDB and an explicit fake transport:

```sh
npm install --no-save --no-package-lock --ignore-scripts fake-indexeddb@6.2.4
node --test scripts/test_private_brain_settings_shadow.mjs
```

This exercises the real local append/export/import/hash verification code, explicit checkbox
flow, synthetic owner capability, readback, conflicts, cap, paused in-flight dispatch, and
deletion readback. Global fetch is replaced with a throwing no-network guard. This is neither
production Azure evidence nor a live page integration nor a physical iPhone test.
