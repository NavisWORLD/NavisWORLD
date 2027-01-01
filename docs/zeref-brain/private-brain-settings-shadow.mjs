// Shadow controller for the proposed #1673 Azure bridge. No live route, no mount on import.
// The production factory stays disabled until a separately reviewed deployment and consent proof.
import { exportGitMemoryBundle, importGitMemoryBundle, readMemoryHead, verifyMemoryLedger, exportBoundedPrivateBundle, withQuiescedPrivateLedger } from './git-memory.mjs?v=memory2';

export const PRIVATE_BRAIN_LIMITS = Object.freeze({ events: 1024, bytes: 262144 });
const OWNER = 'zeref.privateBrainCapability.v1';
const CONSENT = 'zeref.privateBrainConsent.v1';
const CONSENT_EPOCH = 'zeref.privateBrainConsentEpoch.v1';
const TOKEN = /^zpb1\.[0-9a-f]{64}$/;
const SHA = /^[0-9a-f]{64}$/;
const FIXTURE_ENDPOINT = 'https://zeref-private-brain.fixture.workers.dev';
const LIVE_ENDPOINT = 'https://zeref-private-brain.pheras-king.workers.dev';
const ZERO = '0'.repeat(64);
const code = name => Object.assign(new Error(name), { code: name });
const safeCode = (value, fallback = 'PRIVATE_BRIDGE_UNAVAILABLE') =>
  typeof value === 'string' && /^[A-Z_]{3,64}$/.test(value) ? value : fallback;
const defaultLedger = Object.freeze({
  head: readMemoryHead, exportBundle: exportGitMemoryBundle, importBundle: importGitMemoryBundle,
});

// Server and client both check the cap and exact chain. Reuse the canonical local validator;
// never rewrite, trim, rehash or silently merge a conflicting history.
export async function inspectPrivateLedgerBundle(text) {
  if (typeof text !== 'string') throw code('INVALID_LEDGER');
  const bytes = new TextEncoder().encode(text).byteLength;
  if (bytes > PRIVATE_BRAIN_LIMITS.bytes) throw code('LEDGER_CAP');
  const lines = text.trim().split(/\r?\n/);
  if (lines.length > PRIVATE_BRAIN_LIMITS.events + 1) throw code('LEDGER_CAP');
  let header, rows;
  try { header = JSON.parse(lines[0]); rows = lines.slice(1).map(row => JSON.parse(row)); }
  catch { throw code('INVALID_LEDGER'); }
  if (header?.schema !== 'zeref-git-memory-bundle-v1' || header.identity !== 'bb-deada969' ||
      header.eventCount !== rows.length || !SHA.test(header.head || '')) throw code('INVALID_LEDGER');
  const verified = await verifyMemoryLedger(rows);
  if (!verified.valid || verified.head !== header.head) throw code('LEDGER_HASH_MISMATCH');
  // Existing local ledger retains full fidelity; the cloud bridge does not accept inline media.
  if (rows.some(row => /data:(?:image|audio|video)\//i.test(row.content || '') ||
      Object.values(row.metadata || {}).some(v => typeof v === 'string' && /data:(?:image|audio|video)\//i.test(v))))
    throw code('MEDIA_NOT_ACCEPTED');
  return Object.freeze({ bytes, eventCount: rows.length, head: verified.head });
}

function validStatus(data) {
  return data?.active === true && Number.isSafeInteger(data.revision) && data.revision >= 1 &&
    Number.isSafeInteger(data.eventCount) && data.eventCount >= 0 &&
    data.eventCount <= PRIVATE_BRAIN_LIMITS.events && SHA.test(data.head || '') &&
    (data.eventCount !== 0 || data.head === ZERO);
}
function publicStatus(data) {
  if (!validStatus(data)) throw code('INVALID_PRIVATE_RECEIPT');
  return Object.freeze({ revision: data.revision, eventCount: data.eventCount, head: data.head });
}

// Requires a shared cross-tab owner lock and a separate writer-quiescence gate (for import).
// A production mount must supply real locks; synthetic fixtures use deterministic test gates.
// No default browser fetch or arbitrary endpoint argument is accepted here.
export function createPrivateBrainSettingsShadow(options={}) {return createPrivateBrainController({...options,shadow:true,endpoint:FIXTURE_ENDPOINT});}
function createPrivateBrainController({ storage, fixtureFetch, withOwnerLock,
    withQuiescedLedger, ledger = defaultLedger, shadow, endpoint } = {}) {
  if (!storage?.getItem || !storage?.setItem || !storage?.removeItem ||
      typeof fixtureFetch !== 'function' || typeof withOwnerLock !== 'function' ||
      typeof withQuiescedLedger !== 'function' || !ledger?.head || !ledger?.exportBundle || !ledger?.importBundle)
    throw code('SHADOW_FIXTURE_REQUIRED');
  let busy = false, epoch = 0, remote = null, local = null, error = null, erased = false;
  function token() { const value = storage.getItem(OWNER); return TOKEN.test(value || '') ? value : null; }
  function consented() { return storage.getItem(CONSENT) === '1'; }
  function currentGeneration() { return storage.getItem(CONSENT_EPOCH) || '0'; }
  function unchanged(start) { return start.epoch === epoch && start.generation === currentGeneration(); }
  function assertActive(start) {
    if (!unchanged(start) || !consented() || !token()) throw code('CLOUD_PAUSED');
  }
  function state() {
    // Never expose credential, message contents, endpoint input, or raw server error bodies.
    return Object.freeze({ shadow, busy, enabled: consented() && !!token(), hasPrivateOwner: !!token(),
      erased, remote, local, error, limits: PRIVATE_BRAIN_LIMITS });
  }
  async function call(method, path, body, credential = token()) {
    const headers = {};
    if (credential) headers.Authorization = 'Bearer ' + credential;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response, data;
    try {
      response = await fixtureFetch(endpoint + path, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal:AbortSignal.timeout(20000),
      });
      data = await response.json();
    } catch { throw code('PRIVATE_BRIDGE_UNAVAILABLE'); }
    if (!response.ok || data?.ok !== true) throw code(safeCode(data?.status));
    return data;
  }
  async function run(action) {
    if (busy) throw code('PRIVATE_BRAIN_BUSY');
    busy = true; error = null;
    const start = { epoch, generation: currentGeneration() };
    try { await withOwnerLock(() => action(start)); }
    catch (err) { error = safeCode(err?.code); throw code(error); }
    finally { busy = false; }
    return state();
  }
  async function boundedLocal() {
    const head = await ledger.head();
    if (head?.verified !== true || !Number.isSafeInteger(head.sequence) || head.sequence < 0 || !SHA.test(head.head || ''))
      throw code('LOCAL_LEDGER_UNVERIFIED');
    // Avoid a full export on an already oversized ledger, especially on phones.
    if (head.sequence > PRIVATE_BRAIN_LIMITS.events) throw code('LEDGER_CAP');
    const bundle = await ledger.exportBundle();
    const info = await inspectPrivateLedgerBundle(bundle);
    if (head.sequence !== info.eventCount || head.head !== info.head) throw code('LOCAL_LEDGER_CHANGED');
    local = info;
    return { bundle, info };
  }
  function pause() {
    epoch += 1;
    storage.setItem(CONSENT_EPOCH, String(Number(currentGeneration()) + 1));
    storage.removeItem(CONSENT);
    return state();
  }
  return Object.freeze({
    state, pause,
    async enable(explicitConsent) {
      if (explicitConsent !== true) throw code('EXPLICIT_CLOUD_CONSENT_REQUIRED');
      return run(async start => {
        if (!unchanged(start)) throw code('CLOUD_PAUSED');
        // Preflight before issuing a remote identity. Owner access is lost if local storage is cleared.
        const probe = OWNER + '.storageProbe';
        storage.setItem(probe, '1');
        if (storage.getItem(probe) !== '1') throw code('PRIVATE_STORAGE_UNAVAILABLE');
        storage.removeItem(probe);
        let result;
        if (token()) result = await call('GET', '/v1/session');
        else {
          result = await call('POST', '/v1/session', { consent: true, schema: 'zeref-pages-private-consent/v1' }, null);
          if (!TOKEN.test(result.token || '')) throw code('INVALID_PRIVATE_CAPABILITY');
          // Store capability even if a local pause happened while issue was in flight; no ledger sent.
          storage.setItem(OWNER, result.token);
        }
        remote = publicStatus(result);
        if (!unchanged(start)) throw code('CLOUD_PAUSED');
        storage.setItem(CONSENT, '1');
        erased = false;
        return state();
      });
    },
    async sync() {
      if (!consented() || !token()) throw code('EXPLICIT_CLOUD_CONSENT_REQUIRED');
      return run(async start => {
        assertActive(start);
        const { bundle, info } = await boundedLocal();
        assertActive(start);
        const current = publicStatus(await call('GET', '/v1/session'));
        assertActive(start);
        remote = current;
        if (current.eventCount > info.eventCount) throw code('REMOTE_LEDGER_AHEAD');
        if (current.eventCount === info.eventCount && current.head !== info.head) throw code('LEDGER_PREFIX_CONFLICT');
        if (current.eventCount !== info.eventCount || current.head !== info.head) {
          const receipt = publicStatus(await call('PUT', '/v1/ledger', { revision: current.revision, bundle }));
          assertActive(start);
          if (receipt.head !== info.head || receipt.eventCount !== info.eventCount) throw code('WRITE_READBACK_CONFLICT');
        }
        const readback = publicStatus(await call('GET', '/v1/session'));
        assertActive(start);
        if (readback.head !== info.head || readback.eventCount !== info.eventCount) throw code('WRITE_READBACK_CONFLICT');
        remote = readback;
        return state();
      });
    },
    async restore(explicitRestore) {
      if (explicitRestore !== true) throw code('EXPLICIT_RESTORE_REQUIRED');
      if (!consented() || !token()) throw code('EXPLICIT_CLOUD_CONSENT_REQUIRED');
      return run(async start => {
        assertActive(start);
        const data = await call('GET', '/v1/ledger');
        assertActive(start);
        const receipt = publicStatus(data), info = await inspectPrivateLedgerBundle(data.bundle);
        if (receipt.head !== info.head || receipt.eventCount !== info.eventCount) throw code('INVALID_PRIVATE_RECEIPT');
        return withQuiescedLedger(async () => {
          // Only import via the original append-only verifier, never overwrite/drop local rows.
          assertActive(start);
          const before = await ledger.head();
          if (before?.verified !== true || !Number.isSafeInteger(before.sequence)) throw code('LOCAL_LEDGER_UNVERIFIED');
          if (before.sequence > info.eventCount) throw code('LOCAL_LEDGER_AHEAD');
          assertActive(start);
          let imported;
          try { imported = await ledger.importBundle(data.bundle); }
          catch { throw code('LOCAL_RESTORE_CONFLICT'); }
          if (imported?.total !== info.eventCount || imported?.head !== info.head) throw code('LOCAL_RESTORE_READBACK_CONFLICT');
          const readback = await ledger.head();
          if (readback?.verified !== true || readback.sequence !== info.eventCount || readback.head !== info.head)
            throw code('LOCAL_RESTORE_READBACK_CONFLICT');
          remote = receipt; local = info;
          assertActive(start);
          return state();
        });
      });
    },
    async revoke(explicitErasure) {
      if (explicitErasure !== true || !token()) throw code('EXPLICIT_ERASURE_REQUIRED');
      // Pause now. Keep the capability until server confirms active-record absence; retry if pending.
      pause();
      return run(async () => {
        const result = await call('DELETE', '/v1/session', { confirm: true });
        if (result.revoked !== true || result.activeRecordAbsent !== true) throw code('ERASURE_PENDING');
        storage.removeItem(OWNER);
        remote = null; erased = true;
        return state();
      });
    },
  });
}

// Fixed, reviewed HTTPS service only. No user-provided destination, no API key.
// Real browser cross-tab lock; no weaker fallback. Only explicit actions make calls.
export function createLivePrivateBrainSettings({storage,canWrite=()=>true} = {}) {
  if(!storage||!globalThis.navigator?.locks?.request)throw code('PRIVATE_BRIDGE_NOT_DEPLOYED');
  let importWhileLocked=null;
  const withOwnerLock=fn=>navigator.locks.request('zeref-private-brain-owner-v1',()=>{if(!canWrite())throw code('LOCAL_LEDGER_BUSY');return fn();});
  const withQuiescedLedger=fn=>withQuiescedPrivateLedger(async importer=>{
    if(!canWrite())throw code('LOCAL_LEDGER_BUSY');
    importWhileLocked=importer;try{return await fn();}finally{importWhileLocked=null;}
  });
  const ledger={head:readMemoryHead,exportBundle:exportBoundedPrivateBundle,importBundle:text=>{if(!importWhileLocked)throw code('LOCAL_LEDGER_BUSY');return importWhileLocked(text);}};
  return createPrivateBrainController({storage,fixtureFetch:(url,opts)=>globalThis.fetch(url,opts),withOwnerLock,withQuiescedLedger,ledger,shadow:false,endpoint:LIVE_ENDPOINT});
}

// Unmounted renderer, tested via a synthetic document. No lifecycle or network starts on import.
// Future integration must call this only after proof and user-facing privacy review.
export function mountPrivateBrainSettingsShadow(root, controller, doc = root?.ownerDocument) {if(controller?.state()?.shadow!==true)throw code('SHADOW_FIXTURE_REQUIRED');return mountPrivateBrainSettings(root,controller,doc);}
export function mountPrivateBrainSettings(root, controller, doc = root?.ownerDocument, onChange=()=>{}) {
  if (!root || !doc?.createElement || typeof controller?.state()?.shadow !== 'boolean') throw code('SHADOW_FIXTURE_REQUIRED');
  const shadow=controller.state().shadow;
  const section = doc.createElement('section');
  section.dataset.privateBrainShadow = shadow?'1':'0';
  if(!shadow)section.className='settings-group';
  const add = (tag, text, parent = section) => {
    const node = doc.createElement(tag); node.textContent = text; parent.append(node); return node;
  };
  add('h3', shadow?'Private cloud brain (shadow preview)':'My private Azure brain');
  add('p', 'Your private local brain works without an account key. Optional Azure backup needs explicit consent; the server issues a private owner credential automatically.');
  add('p', (shadow?'This shadow is not connected to Azure. ':'Optional automatic backup to NavisWORLD’s Azure storage. ')+ 'Cloud backup contains the verified local experience ledger, which may include conversations, lesson candidates and numeric receipts; not model weights or raw media. No public upload or teacher access.');
  add('p', 'Clearing browser storage can lose cloud recovery access. Export local memory first. Cloud erasure confirms active record absence, not provider-managed backups.');
  const consentLabel = add('label', shadow?' I choose private cloud storage for my local memory.':' I choose automatic private Azure backups of my local experience ledger.');
  const consent = doc.createElement('input'); consent.type = 'checkbox'; consentLabel.prepend(consent);
  const enable = add('button', 'Enable private brain');
  const sync = add('button', 'Sync verified local memory');
  const pause = add('button', 'Pause cloud storage');
  const restoreLabel = add('label', ' I choose to append a verified cloud backup to this browser.');
  const restoreCheck = doc.createElement('input'); restoreCheck.type = 'checkbox'; restoreLabel.prepend(restoreCheck);
  const restore = add('button', 'Restore verified cloud memory');
  const eraseLabel = add('label', ' I confirm revocation and deletion of my active cloud record.');
  const eraseCheck = doc.createElement('input'); eraseCheck.type = 'checkbox'; eraseLabel.prepend(eraseCheck);
  const erase = add('button', 'Revoke and delete cloud memory');
  const status = add('p', shadow?'Shadow preview; no live cloud connection.':'Private cloud storage off. No visitor key required.');
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  for (const button of [enable, sync, pause, restore, erase]) {button.type = 'button';if(!shadow)button.className='brain-go';}
  function refresh() {
    const s = controller.state();
    enable.disabled = s.busy || !consent.checked || s.enabled;
    sync.disabled = s.busy || !s.enabled;
    pause.disabled = !s.enabled;
    restore.disabled = s.busy || !s.enabled || !restoreCheck.checked;
    erase.disabled = s.busy || !s.hasPrivateOwner || !eraseCheck.checked;
    const receipt = s.remote ? ' Remote ' + s.remote.eventCount + ' events, rev ' + s.remote.revision + ', head ' + s.remote.head + '.' : '';
    const localInfo = s.local ? ' Local backup ' + s.local.eventCount + ' events, ' + s.local.bytes + ' bytes.' : '';
    status.textContent = (shadow?'Shadow only. ':'') + (s.erased ? 'Active cloud record absent.' : s.enabled ? 'Consent active.' : 'Cloud storage paused.') +
      receipt + localInfo + ' Cap: ' + s.limits.events + ' events / ' + s.limits.bytes + ' bytes.' + (s.error ? ' ' + s.error : '');
  }
  const run = fn => async () => {
    try { const pending = fn(); refresh(); await pending; } catch { /* safe controller status only */ }
    finally { refresh(); onChange(); }
  };
  for (const box of [consent, restoreCheck, eraseCheck]) box.addEventListener('change', refresh);
  enable.addEventListener('click', run(() => controller.enable(consent.checked)));
  sync.addEventListener('click', run(() => controller.sync()));
  pause.addEventListener('click', () => { controller.pause(); consent.checked = false; refresh(); onChange(); });
  restore.addEventListener('click', run(() => controller.restore(restoreCheck.checked)));
  erase.addEventListener('click', run(() => controller.revoke(eraseCheck.checked)));
  root.append(section); refresh();
  return Object.freeze({ refresh, section });
}
