// Lane S revamp contract: settings only in Settings, main flow clean,
// demo path, model picker labels, lazy, DOM budget, no DOT, plain words.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { preflightDevice, preflightLine } from '../docs/device-preflight.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const index = read('docs/index.html');
const chat = read('docs/chat.js');
const boot = read('docs/boot-guard.js');
const live = read('docs/live-math.html');
const onyxx = read('docs/onyxx-console.html');
const pages = { index, live, onyxx,
  her54: read('docs/onyxx-her54.html'), thoughts: read('docs/thoughts.html'),
  universe: read('docs/universe-model.html'), heartbeat: read('docs/heartbeat-observatory.html') };
for (const [name, html] of Object.entries(pages)) {
  assert.ok(!html.includes('—'), name + ' has no em dash');
  assert.ok(!/\bDOT\b/.test(html), name + ' has no DOT naming');
  assert.ok((html.match(/</g) || []).length < 4000, name + ' DOM budget');
}
// Settings controls live inside the Settings panel only, on Main.
const settingsAt = index.indexOf('id="panel-settings"');
const planetaryAt = index.indexOf('id="panel-planetary"');
assert.ok(settingsAt > 0 && planetaryAt > settingsAt);
for (const id of ['model-picker','mouth-switch','call-profile','voice-picker','voice-rate',
  'provider-select','provider-key','git-memory-token','device-compute-toggle',
  'models-search','models-discover','models-cancel','text-size-toggle','motion-toggle']) {
  const at = index.indexOf('id="' + id + '"');
  assert.ok(at > settingsAt && at < planetaryAt, id + ' only in Settings');
}
assert.ok(!index.includes('id="tab-models"'), 'no Models tab in main flow');
assert.ok(index.includes('id="panel-models"'), 'old panel-models route kept inside Settings');
assert.ok(index.indexOf('id="panel-models"') > settingsAt, 'panel-models nested in Settings');
// Create is main flow, not buried in Settings.
const createAt = index.indexOf('id="panel-create"');
assert.ok(createAt > 0 && createAt < settingsAt, 'Create panel in main flow');
assert.ok(index.indexOf('id="create-continuant"') > createAt &&
  index.indexOf('id="create-continuant"') < settingsAt, 'create card in Create panel');
assert.match(chat, /create: \['create', 'create-continuant'\]/);
// Talk main flow: demo steps, call, composer. No settings selects.
const talk = index.slice(index.indexOf('id="panel-talk"'), index.indexOf('id="panel-create"'));
const guide = index.slice(index.indexOf('id="panel-info"'), index.indexOf('id="panel-zeref"'));
for (const step of ['create','talk','call','senses']) {
  assert.ok(guide.includes('data-demo-step="' + step + '"') && !talk.includes('data-demo-step="' + step + '"'), 'demo step survives in Guide, not Talk ' + step);
}
assert.match(guide, /First visit\?/); assert.match(guide, /no account/);
assert.match(talk, /id="first-wake-banner" hidden/);
assert.match(talk, /id="mouth-details"/);
assert.match(talk, /id="starter-dismiss"/);
assert.ok(!/<select/.test(talk), 'no select setting in Talk');
assert.ok(!/ONNX|WASM|WebGPU|quantization|IndexedDB/.test(talk), 'plain words in Talk');
// Model picker labels exact, pinned default.
assert.match(index, /<option value="pinned" selected>Zeref pinned, speaker<\/option>/);
assert.match(index, /Teacher behind glass, TEACHER_NOT_BEAST_VOICE/);
assert.match(index, /Guest model, isolated/);
assert.match(chat, /zeref-modelpick/);
// Lazy: preflight and models load on tap, not in the initial graph.
assert.ok(!/<script[^>]+device-preflight/.test(index));
assert.ok(!chat.includes('device-preflight'), 'Wake preflight is lane R, no duplicate');
assert.match(read('docs/device-preflight.mjs'), /planModelPreflight/);
assert.match(boot, /'tab-settings': 'settings'/);
assert.ok(!boot.includes("'tab-models'"));
assert.match(boot, /models: \['onyxx-models\.mjs/);
assert.match(boot, /model-shelf-settings/);
// Live Math: demo steps, voice pick only in Settings, picker pinned.
for (const step of ['Create','Talk','Call','Senses']) {
  assert.ok(live.includes('data-demo="' + step + '"'), 'live demo ' + step);
}
assert.ok(!live.includes("card('Senses and settings'"), 'no settings card in Create');
assert.strictEqual((live.match(/'Voice profile'/g) || []).length, 1, 'voice pick only in Settings');
assert.match(live, /Voice and model picks live in Settings/);
assert.match(live, /import\('\.\/device-preflight\.mjs'\)/);
assert.match(live, /\['pinned','Zeref pinned · speaker'\]/);
// Onyxx: settings controls only in the system settings section.
const sysAt = onyxx.indexOf('Settings and session controls');
for (const id of ['auto-refresh','refresh-interval','pause-hidden','text-size','density','settings-reset']) {
  assert.ok(onyxx.indexOf('id="' + id + '"') > sysAt, id + ' in Onyxx settings');
}
assert.match(onyxx, /First visit demo/);
assert.match(onyxx, /Settings stay in Settings/);
assert.ok(!onyxx.includes('Create in Settings'));
// Labels and holds stay exact.
for (const label of ['MEASURED','DERIVED','SIMULATED','RECORDED','STALE','TEACHER_NOT_BEAST_VOICE']) {
  assert.ok(index.includes(label) || live.includes(label) || onyxx.includes(label), 'label ' + label);
}
assert.match(index, /Tim \/ Farnsworth/);
assert.match(index, /Integrated in Talk/);
// Preflight pure behavior, safe fallback, never blocks.
assert.strictEqual(preflightDevice({ wasm: false, worker: false }).level, 'safe');
assert.strictEqual(preflightDevice({ wasm: true, worker: true, cached: true, userAgent: 'Desktop' }).level, 'ready');
assert.strictEqual(preflightDevice({ wasm: true, worker: true, userAgent: 'iPhone' }).level, 'careful');
assert.match(preflightLine(preflightDevice({ wasm: true, worker: true, cached: true })), /Device check/);

// One nav row, unique labels everywhere in navigation.
const navBlock = index.match(/<nav class="section-bar tabs"[\s\S]*?<\/nav>/)[0];
const navLabels = [...navBlock.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map(m => m[1].trim());
assert.deepStrictEqual(navLabels, ['Guide','Talk','Call','Create','Senses','Growth','Eternity','Skill receipts','Receipts','Settings']);
assert.strictEqual(new Set(navLabels).size, navLabels.length, 'unique nav labels');
assert.strictEqual((index.match(/class="section-bar/g) || []).length, 1, 'one nav row');
assert.ok(!index.includes('aria-label="Page sections"'), 'no second tab row');
assert.match(navBlock, /hidden>/, 'old routing rail is not rendered');
const visibleNav = index.match(/<nav class="habit-nav"[\s\S]*?<\/nav>/)[0];
assert.strictEqual((visibleNav.match(/class="habit-item"/g) || []).length, 5);
assert.match(index, /<dialog class="settings-sheet cosmic-sheet" id="settings-sheet"/);
assert.match(index, /<details class="galaxy-details" id="panel-planetary"><summary>Local skills and credits<\/summary>/);
// Start a beast lives in Create, not under a Settings heading.
assert.ok(index.indexOf('Start a beast') > createAt && index.indexOf('Start a beast') < settingsAt);
// Diary freshness: ticks land about every 40 minutes, STALE at 90.
assert.match(chat, /5400000/);
assert.match(chat, /Diary ticks land about every 40 minutes/);

console.log('revamp contract ok');
