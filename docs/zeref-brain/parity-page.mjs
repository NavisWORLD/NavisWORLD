// Replay test for Zeref's in-browser brain: every published build x every graph-optimization setting,
// 9 saved prompts, token for token against the torch ground truth (parity-reference.json).
// Measure-only: it never changes which build or setting the chat page uses.
import { ort, readManifest, modelBytes, verifiedTokenizer } from './brain.mjs';
import { reply } from './core.mjs';
import { replayPair } from './replay-pair.mjs';
import { currentServingMatch } from './current-serving-match.mjs';
import {collectDeviceInputs,planModelPreflight,preflightText} from '../model-preflight.mjs?v=1';

const SETTINGS = ['disabled', 'basic', 'all']; // numThreads stays 1: GitHub Pages cannot send cross-origin isolation headers
const $ = (id) => document.getElementById(id);

async function builds() {
  const out = [{ name: 'fp32', man: await readManifest('manifest.json') }];
  try { out.push({ name: 'fp16', man: await readManifest('manifest.fp16.json') }); }
  catch { out.push({ name: 'fp16', man: null }); } // not published on this site yet
  return out;
}

function row(cells, scores = []) {
  const tr = document.createElement('tr');
  for (const c of cells) { const td = document.createElement('td'); td.textContent = c; tr.append(td); }
  scores.forEach((score, i) => { tr.children[2+i].className = score === 'unmeasured' ? '' : score.split('/')[0] === score.split('/')[1] ? 'ok' : 'bad'; });
  $('rows').append(tr);
}

export async function runReplay(onPhase = () => {}) {
  const ref = await (await fetch(new URL('parity-reference.json', import.meta.url), { cache: 'no-cache' })).json();
  const fixtureResponse = await fetch(new URL('current-serving-reference.json', import.meta.url), { cache: 'no-cache' });
  const fixture = fixtureResponse.ok ? await fixtureResponse.json() : null;
  const result = { schema: 'zeref-browser-replay-v1', userAgent: navigator.userAgent, ort: ort.env.versions, runs: [] };
  for (const b of await builds()) {
    if (!b.man) { result.runs.push({ build: b.name, published: false }); continue; }
    const plan=planModelPreflight({...await collectDeviceInputs(),kind:'pinned',device:'wasm',modelBytes:b.man.onnx.bytes,contextTokens:448});
    if(!plan.allowed)throw Error(preflightText(plan));
    onPhase(b.name + ': '+preflightText(plan));
    onPhase(b.name + ': downloading + sha256 check');
    const { buf } = await modelBytes(b.man, (p) => onPhase(b.name + ': ' + p.phase), { useCache: false });
    const tok = await verifiedTokenizer(b.man);
    if (ref.checkpoint_sha256 !== b.man.provenance.checkpoint_sha256) throw new Error(b.name + ' build is not the reference checkpoint');
    for (const setting of SETTINGS) {
      onPhase(b.name + ' / ' + setting + ': starting session');
      const session = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: setting });
      let frozenOk = 0, ok = 0, currentOk = 0, currentMeasured = false, pieces = 0, ms = 0; const diffs = [];
      for (const g of ref.greedy) {
        onPhase(b.name + ' / ' + setting + ': ' + JSON.stringify(g.text.slice(0, 32)));
        const t0 = performance.now();
        const r = await reply(ort, session, b.man.dims, tok, g.history, g.text);
        const pair = await replayPair(ort, session, b.man.dims, tok, g, r);
        if (pair.frozenMatch) frozenOk++;
        if (!pair.samePrompt) pieces += pair.frozenIds.length;
        ms += performance.now() - t0; pieces += r.tokenIds.length;
        const same = pair.servingMatch;
        if (same) ok++;
        const current = currentServingMatch(fixture, b.man, g, r);
        if (current !== null) { currentMeasured = true; if (current) currentOk++; }
        if (!same || !pair.frozenMatch || current === false) diffs.push({
          currentServingMatch: current,
          samePrompt: pair.samePrompt, frozenMatch: pair.frozenMatch, frozenReply: pair.frozenText,
          exportPromptTokens: g.prompt_ids.length, servingPromptTokens: r.promptIds.length, text: g.text.slice(0, 40), at: r.tokenIds.findIndex((t, i) => t !== g.torch_ids[i]), got: r.text, want: g.reply });
      }
      await session.release();
      result.runs.push({ build: b.name, published: true, onnx_sha256: b.man.onnx.sha256, bytes: b.man.onnx.bytes,
        setting, frozenMatch: frozenOk + '/' + ref.greedy.length, match: ok + '/' + ref.greedy.length, currentMatch: currentMeasured ? currentOk + '/' + ref.greedy.length : 'unmeasured', ms_per_piece: +(ms / Math.max(1, pieces)).toFixed(1), diffs });
    }
  }
  return result;
}

$('go').addEventListener('click', async () => {
  $('go').disabled = true; $('rows').textContent = ''; $('result').textContent = '';
  try {
    const res = await runReplay((t) => { $('phase').textContent = t + '…'; });
    for (const r of res.runs) {
      if (!r.published) { row([r.build, '-', 'not published on this site', '-', '-', '-', '-']); continue; }
      row([r.build + ' (' + (r.bytes / 1e6).toFixed(1) + ' MB)', 'wasm · opt ' + r.setting + ' · 1 thread', r.frozenMatch, r.match, r.currentMatch, String(r.ms_per_piece),
        r.diffs.length ? r.diffs[0].text + (r.diffs[0].samePrompt ? ' @ piece ' + r.diffs[0].at : ' (prompt changed)') : '-'], [r.frozenMatch, r.match, r.currentMatch]);
    }
    $('phase').textContent = 'done';
    $('result').textContent = JSON.stringify(res, null, 1);
    window.__zerefReplay = res;
  } catch (err) {
    $('phase').textContent = 'stopped: ' + (err && err.message ? err.message : 'error') + ' (nothing was made up)';
    window.__zerefReplay = { error: String(err && err.message) };
  } finally { $('go').disabled = false; }
});
