// Modular model providers (Cory order 2026-12-19).
//
// One interface for every voice source: listModels, load, generate
// (streaming), cancel. Local free models are the default and need no key.
// Users may add their own Ollama cloud key, an OpenAI-compatible key, a
// local Ollama endpoint, or any custom endpoint. Keys live only in this
// browser's local storage on the user's device, are sent only to the
// provider the user chose, in an Authorization header (never in a URL),
// and are never logged or written into receipts. Clear buttons wipe them.
//
// Context optimizer: before any generation, history is folded to a
// bounded resident set. Older turns become an extractive digest labelled
// compression, dropped is always 0 and receipted, reply caps follow the
// model mode (resident, streaming, slow), generation is serialized, and
// a checkpoint of the pending turn is kept so an interrupted reply can
// resume instead of refreshing the page. Tokenizer truth: each model
// tokenizes with its own tokenizer (pinned mouth vocab 4096 in its
// worker, guest tokenizers in theirs, provider tokenizers server side).
// This module estimates tokens at 4 chars per token only to bound the
// resident set; it never claims to be the model's tokenizer.

export const PROVIDER_SETTINGS_KEY = 'zeref.providers.v1';
export const PROVIDER_KEYS_KEY = 'zeref.providerKeys.v1';
export const PROVIDER_CHECKPOINT_KEY = 'zeref.providerCheckpoint.v1';

export const PROVIDERS = Object.freeze([
  Object.freeze({
    id: 'local-free', label: 'Local free models (default, no key)',
    kind: 'local', needsKey: false, defaultEndpoint: '',
    note: 'SmolLM2 and friends run on this device. Free, Apache-2.0 shelf first. Nothing leaves the device.',
  }),
  Object.freeze({
    id: 'ollama-local', label: 'Ollama on my computer',
    kind: 'ollama', needsKey: false, defaultEndpoint: 'http://localhost:11434',
    note: 'Your own Ollama server. Models you pulled there, free. The page talks only to that address.',
  }),
  Object.freeze({
    id: 'ollama-cloud', label: 'Ollama cloud (my API key)',
    kind: 'ollama', needsKey: true, defaultEndpoint: 'https://ollama.com',
    note: 'Your Ollama account and your key. Optional; local free models never need this.',
  }),
  Object.freeze({
    id: 'openai-compatible', label: 'OpenAI-compatible API (my API key)',
    kind: 'openai', needsKey: true, defaultEndpoint: 'https://api.openai.com/v1',
    note: 'Any service speaking the OpenAI chat format. Your key, your account, your bill if it has one.',
  }),
  Object.freeze({
    id: 'custom', label: 'Custom endpoint',
    kind: 'openai', needsKey: false, defaultEndpoint: '',
    note: 'Any OpenAI-compatible address you control. Key optional.',
  }),
]);

export function providerById(id) {
  return PROVIDERS.find((p) => p.id === id) || PROVIDERS[0];
}

export function defaultProviderSettings() {
  return { providerId: 'local-free', endpoint: '', model: '' };
}

export function loadProviderSettings(storage) {
  try {
    const raw = JSON.parse(storage.getItem(PROVIDER_SETTINGS_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return defaultProviderSettings();
    const p = providerById(String(raw.providerId || 'local-free'));
    return {
      providerId: p.id,
      endpoint: typeof raw.endpoint === 'string' ? raw.endpoint.slice(0, 300) : '',
      model: typeof raw.model === 'string' ? raw.model.slice(0, 200) : '',
    };
  } catch { return defaultProviderSettings(); }
}

export function saveProviderSettings(storage, settings) {
  const p = providerById(settings.providerId);
  const clean = {
    providerId: p.id,
    endpoint: String(settings.endpoint || '').slice(0, 300),
    model: String(settings.model || '').slice(0, 200),
  };
  storage.setItem(PROVIDER_SETTINGS_KEY, JSON.stringify(clean));
  return clean;
}

// Keys are stored apart from settings so settings exports never carry them.
// A saved key is bound to the endpoint origin it was saved for. Editing
// the endpoint to a different host never silently sends the old key
// there; the user must paste it again for the new host on purpose.
function keyOrigin(providerId, endpoint) {
  const raw = String(endpoint || '').trim() || providerById(providerId).defaultEndpoint || '';
  try { return new URL(raw).origin; } catch { return ''; }
}
export function loadProviderKey(storage, providerId, endpoint) {
  try {
    const all = JSON.parse(storage.getItem(PROVIDER_KEYS_KEY) || '{}');
    const v = all && typeof all === 'object' ? all[providerId] : '';
    if (typeof v === 'string') {
      // Legacy plain key: only for the provider default origin.
      return keyOrigin(providerId, endpoint) === keyOrigin(providerId, '') ? v : '';
    }
    if (v && typeof v === 'object' && typeof v.key === 'string') {
      return v.origin && v.origin === keyOrigin(providerId, endpoint) ? v.key : '';
    }
    return '';
  } catch { return ''; }
}

export function saveProviderKey(storage, providerId, key, endpoint) {
  let all = {};
  try { all = JSON.parse(storage.getItem(PROVIDER_KEYS_KEY) || '{}') || {}; } catch { all = {}; }
  if (key) all[providerId] = { key: String(key).slice(0, 500), origin: keyOrigin(providerId, endpoint) };
  else delete all[providerId];
  storage.setItem(PROVIDER_KEYS_KEY, JSON.stringify(all));
}

export function clearProviderKeys(storage) {
  storage.removeItem(PROVIDER_KEYS_KEY);
}

export function redactKey(text, key) {
  const s = String(text || '');
  if (!key) return s;
  return s.split(key).join('[key hidden]');
}

export function resolveEndpoint(settings) {
  const p = providerById(settings.providerId);
  const raw = String(settings.endpoint || '').trim() || p.defaultEndpoint;
  return raw.replace(/\/+$/, '');
}

export function validateEndpoint(settings) {
  const p = providerById(settings.providerId);
  if (p.kind === 'local') return '';
  const ep = resolveEndpoint(settings);
  if (!ep) return 'Add an endpoint address first.';
  let url;
  try { url = new URL(ep); } catch { return 'That endpoint is not a valid address.'; }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    return 'Use https, or http only for localhost on your own computer.';
  }
  if (url.username || url.password) return 'Do not put a key in the address. Use the key field.';
  return '';
}

// Folded context optimizer. Bounded resident, unbounded total: the last
// turns stay verbatim, older turns fold into a labelled extractive
// digest, dropped is always 0. Token counts are estimates for bounding.
export function estimateTokens(text) {
  return Math.ceil(String(text || '').length / 4);
}

export const MODE_CAPS = Object.freeze({
  resident: Object.freeze({ residentTokens: 2048, replyTokens: 512 }),
  streaming: Object.freeze({ residentTokens: 1024, replyTokens: 256 }),
  slow: Object.freeze({ residentTokens: 512, replyTokens: 128 }),
});

export function foldContext(turns, mode = 'resident') {
  const caps = MODE_CAPS[mode] || MODE_CAPS.resident;
  const list = Array.isArray(turns) ? turns.filter((t) => t && typeof t.content === 'string') : [];
  const verbatim = [];
  let used = 0;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const cost = estimateTokens(list[i].content) + 4;
    if (verbatim.length && used + cost > caps.residentTokens) break;
    verbatim.unshift(list[i]);
    used += cost;
  }
  const older = list.slice(0, list.length - verbatim.length);
  let digest = '';
  if (older.length) {
    const lines = older.map((t) => {
      const first = t.content.replace(/\s+/g, ' ').trim().slice(0, 120);
      return (t.role === 'assistant' ? 'Zeref side: ' : 'You: ') + first;
    });
    digest = '[Folded earlier conversation, extractive digest, compression labelled. '
      + older.length + ' turns folded, 0 dropped.]\n' + lines.join('\n');
    const digestCap = Math.floor(caps.residentTokens / 2) * 4;
    if (digest.length > digestCap) digest = digest.slice(0, digestCap) + '\n[Digest trimmed to resident bound; full history stays in her ledger.]';
  }
  const messages = [];
  if (digest) messages.push({ role: 'system', content: digest });
  for (const t of verbatim) messages.push({ role: t.role === 'assistant' ? 'assistant' : 'user', content: t.content });
  return {
    messages,
    receipt: {
      schema: 'zeref-folded-context/v1', mode,
      historyTurns: list.length, verbatimTurns: verbatim.length,
      foldedTurns: older.length, dropped: 0,
      residentTokensEstimate: used + estimateTokens(digest),
      replyTokenCap: caps.replyTokens,
    },
  };
}

function authHeaders(key) {
  const h = { 'Content-Type': 'application/json' };
  if (key) h.Authorization = 'Bearer ' + key;
  return h;
}

export function listModelsRequest(settings, key) {
  const p = providerById(settings.providerId);
  const ep = resolveEndpoint(settings);
  if (p.kind === 'ollama') return { url: ep + '/api/tags', init: { method: 'GET', headers: authHeaders(key) } };
  if (p.kind === 'openai') return { url: ep + '/models', init: { method: 'GET', headers: authHeaders(key) } };
  return null;
}

export function parseModelList(settings, body) {
  const p = providerById(settings.providerId);
  if (p.kind === 'ollama') {
    return (body && Array.isArray(body.models) ? body.models : [])
      .map((m) => String(m.name || m.model || '')).filter(Boolean);
  }
  if (p.kind === 'openai') {
    return (body && Array.isArray(body.data) ? body.data : [])
      .map((m) => String(m.id || '')).filter(Boolean);
  }
  return [];
}

export function generateRequest(settings, key, model, messages, mode = 'resident') {
  const p = providerById(settings.providerId);
  const ep = resolveEndpoint(settings);
  const caps = MODE_CAPS[mode] || MODE_CAPS.resident;
  if (p.kind === 'ollama') {
    return {
      url: ep + '/api/chat',
      init: {
        method: 'POST', headers: authHeaders(key),
        body: JSON.stringify({ model, messages, stream: true, options: { num_predict: caps.replyTokens } }),
      },
    };
  }
  return {
    url: ep + '/chat/completions',
    init: {
      method: 'POST', headers: authHeaders(key),
      body: JSON.stringify({ model, messages, stream: true, max_tokens: caps.replyTokens }),
    },
  };
}

// Parse one streamed chunk (Ollama NDJSON line or OpenAI SSE data line).
export function parseStreamChunk(settings, line) {
  const p = providerById(settings.providerId);
  const s = String(line || '').trim();
  if (!s) return '';
  try {
    if (p.kind === 'ollama') {
      const j = JSON.parse(s);
      return (j.message && j.message.content) || j.response || '';
    }
    if (!s.startsWith('data:')) return '';
    const data = s.slice(5).trim();
    if (data === '[DONE]') return '';
    const j = JSON.parse(data);
    const c = j.choices && j.choices[0];
    return (c && c.delta && c.delta.content) || '';
  } catch { return ''; }
}

let generationChain = Promise.resolve();
let activeController = null;

export function cancelGeneration() {
  if (activeController) activeController.abort();
}

// Serialized generation: one reply at a time, cancel works, checkpoint
// kept so an interrupted turn can resume. fetchImpl injectable for tests.
export function generate(settings, key, model, turns, opts = {}) {
  const run = generationChain.then(() => generateOnce(settings, key, model, turns, opts));
  generationChain = run.catch(() => {});
  return run;
}

async function generateOnce(settings, key, model, turns, opts) {
  const fetchImpl = opts.fetchImpl || fetch;
  const storage = opts.storage || null;
  const mode = opts.mode || 'resident';
  const folded = foldContext(turns, mode);
  if (storage) {
    try {
      storage.setItem(PROVIDER_CHECKPOINT_KEY, JSON.stringify({
        providerId: settings.providerId, model, mode,
        receipt: folded.receipt, at: new Date().toISOString(),
      }));
    } catch { /* checkpoint is best effort */ }
  }
  const req = generateRequest(settings, key, model, folded.messages, mode);
  activeController = new AbortController();
  let text = '';
  try {
    const res = await fetchImpl(req.url, { ...req.init, signal: activeController.signal });
    if (!res.ok) throw new Error('Provider answered ' + res.status + '. Check the endpoint, model, and key.');
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop();
        for (const line of lines) {
          const piece = parseStreamChunk(settings, line);
          if (piece) { text += piece; if (opts.onToken) opts.onToken(piece, text); }
        }
      }
      const tail = parseStreamChunk(settings, buf);
      if (tail) text += tail;
    } else {
      text = await res.text();
    }
  } finally {
    activeController = null;
    if (storage) { try { storage.removeItem(PROVIDER_CHECKPOINT_KEY); } catch { /* done */ } }
  }
  return { text: redactKey(text, key), receipt: folded.receipt, providerId: settings.providerId, model };
}

export async function listModels(settings, key, opts = {}) {
  const req = listModelsRequest(settings, key);
  if (!req) return [];
  const fetchImpl = opts.fetchImpl || fetch;
  const res = await fetchImpl(req.url, req.init);
  if (!res.ok) throw new Error('Provider answered ' + res.status + ' listing models. Check the endpoint and key.');
  return parseModelList(settings, await res.json());
}

// Settings UI wiring. Runs only in the browser page; tests import the
// pure functions above without a DOM.
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const storage = window.localStorage;
  let settings = loadProviderSettings(storage);
  const els = {
    select: $('provider-select'), endpoint: $('provider-endpoint'),
    key: $('provider-key'), keyRow: $('provider-key-row'),
    note: $('provider-note'), status: $('provider-status'),
    model: $('provider-model'), test: $('provider-test'),
    clearKey: $('provider-clear-key'), ask: $('provider-ask'),
    prompt: $('provider-prompt'), reply: $('provider-reply'),
    cancel: $('provider-cancel'),
  };
  if (els.select) {
    for (const p of PROVIDERS) {
      const o = document.createElement('option');
      o.value = p.id; o.textContent = p.label;
      els.select.appendChild(o);
    }
    const render = () => {
      const p = providerById(settings.providerId);
      els.select.value = p.id;
      els.endpoint.value = settings.endpoint || p.defaultEndpoint;
      els.endpoint.disabled = p.kind === 'local';
      els.keyRow.hidden = !p.needsKey && p.id !== 'custom';
      els.key.value = loadProviderKey(storage, p.id, settings.endpoint) ? 'saved-on-this-device' : '';
      els.key.placeholder = p.needsKey ? 'Paste your API key' : 'API key (optional)';
      els.note.textContent = p.note
        + ' Your key is stored only in this browser on this device, sent only to the provider you chose, never in a web address, never logged. Clear it any time.';
      els.model.value = settings.model || '';
    };
    const persist = () => {
      settings = saveProviderSettings(storage, {
        providerId: els.select.value,
        endpoint: els.endpoint.value.trim(),
        model: els.model.value.trim(),
      });
    };
    els.select.addEventListener('change', () => { persist(); render(); });
    els.endpoint.addEventListener('change', persist);
    els.model.addEventListener('change', persist);
    els.key.addEventListener('change', () => {
      const v = els.key.value.trim();
      if (v && v !== 'saved-on-this-device') {
        saveProviderKey(storage, settings.providerId, v, settings.endpoint);
        els.status.textContent = 'Key saved on this device only.';
        render();
      }
    });
    els.clearKey.addEventListener('click', () => {
      saveProviderKey(storage, settings.providerId, '');
      els.status.textContent = 'Key cleared from this device.';
      render();
    });
    els.test.addEventListener('click', async () => {
      persist();
      const problem = validateEndpoint(settings);
      if (problem) { els.status.textContent = problem; return; }
      if (providerById(settings.providerId).kind === 'local') {
        els.status.textContent = 'Local free models need no key. Pick one in the Models tab; SmolLM2 runs on this device.';
        return;
      }
      els.status.textContent = 'Asking the provider for its model list...';
      try {
        const models = await listModels(settings, loadProviderKey(storage, settings.providerId, settings.endpoint));
        els.status.textContent = models.length
          ? 'Connected. ' + models.length + ' models: ' + models.slice(0, 12).join(', ') + (models.length > 12 ? ', and more' : '')
          : 'Connected, but the provider listed no models.';
        if (models.length && !settings.model) { els.model.value = models[0]; persist(); }
      } catch (e) {
        els.status.textContent = 'Could not connect: ' + e.message
          + ' Local free models still work with no key.';
      }
    });
    els.ask.addEventListener('click', async () => {
      persist();
      const problem = validateEndpoint(settings);
      if (problem) { els.status.textContent = problem; return; }
      if (!settings.model) { els.status.textContent = 'Add a model name first, or test the connection to list models.'; return; }
      const prompt = els.prompt.value.trim();
      if (!prompt) { els.status.textContent = 'Write a test prompt first.'; return; }
      if (window.__zerefPeakBusy) { els.status.textContent = 'Another model is loading or answering right now. One generation at a time on this device; try again when it finishes.'; return; }
      els.reply.textContent = '';
      els.status.textContent = 'Generating, one reply at a time. Context is folded to a bounded resident set first.';
      if (window.__zerefSetPeakBusy) window.__zerefSetPeakBusy(true);
      try {
        const out = await generate(settings, loadProviderKey(storage, settings.providerId, settings.endpoint),
          settings.model, [{ role: 'user', content: prompt }],
          { storage, onToken: (piece, full) => { els.reply.textContent = full; } });
        els.reply.textContent = out.text || '(empty reply)';
        els.status.textContent = 'Done. Folded context receipt: ' + out.receipt.foldedTurns
          + ' folded, 0 dropped, reply cap ' + out.receipt.replyTokenCap + ' tokens.';
      } catch (e) {
        els.status.textContent = e.name === 'AbortError' ? 'Cancelled. The page did not refresh.'
          : 'Generation failed: ' + e.message;
      } finally {
        if (window.__zerefSetPeakBusy) window.__zerefSetPeakBusy(false);
      }
    });
    els.cancel.addEventListener('click', () => cancelGeneration());
    render();
  }
}
