// Lane W final visual polish contract: clean cosmic shell, Talk first,
// one Settings and one Planetary, receipts collapsed, no nerd wall.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const index = read('docs/index.html');
const onyxx = read('docs/onyxx-console.html');
const live = read('docs/live-math.html');
const shell = read('docs/galaxy-shell.css');
const habit = read('docs/chat-first.css');
assert.match(habit, /#panel-talk \.log\{flex:1 1 0;min-height:0;overflow:auto/);
assert.match(habit, /talk-active \.app\{height:var\(--talk-vh,100dvh\)/);
assert.match(index, /id="zeref-permissions-open"/);
const pages = { index, onyxx, live };

// No em dashes, shared shell cache version, DOM budget preserved.
for (const [name, html] of Object.entries(pages)) {
  assert.ok(!html.includes('\u2014'), name + ' has no em dash');
  assert.ok(html.includes('galaxy-shell.css?v=4'), name + ' uses polished shell');
}
assert.ok(!shell.includes('\u2014'), 'shell has no em dash');
const tags = html => (html.match(/<[a-zA-Z]/g) || []).length;
assert.ok(tags(index) <= 750, 'index DOM budget ' + tags(index));
assert.ok(tags(onyxx) <= 900, 'onyxx DOM budget ' + tags(onyxx));

// Talk first on main and live-math: Talk panel and composer come before
// Create and Settings, and the demo path stays inside Talk.
assert.ok(index.indexOf('id="panel-talk"') < index.indexOf('id="panel-create"'));
assert.ok(index.indexOf('id="panel-talk"') < index.indexOf('id="panel-settings"'));
assert.ok(index.indexOf('id="msg"') < index.indexOf('id="panel-create"'));
assert.ok(live.indexOf('id="talk"') < live.indexOf('id="page"'));
assert.ok(live.indexOf('id="draft"') > live.indexOf('id="talk"'));

// One public nav row and one Settings and one Planetary entry per page.
assert.strictEqual((index.match(/class="section-bar/g) || []).length, 1);
assert.match(index, /<nav class="section-bar tabs"[^>]* hidden>/);
assert.strictEqual((index.match(/class="habit-item"/g)||[]).length,5);
assert.match(index, /class="habit-item"[^>]*data-permissions-open/);
assert.strictEqual((onyxx.match(/class="section-bar"/g) || []).length, 1);
assert.strictEqual((live.match(/id="nav"/g) || []).length, 1);
for (const id of ['tab-settings', 'tab-planetary', 'panel-settings', 'panel-planetary']) {
  assert.strictEqual((index.match(new RegExp('id="' + id + '"', 'g')) || []).length, 1, id + ' once');
}
const liveTabs = live.match(/const tabs=\[[^\]]+\]/)[0];
assert.strictEqual((liveTabs.match(/'Settings'/g) || []).length, 1, 'live Settings tab once');
assert.strictEqual((liveTabs.match(/'Planetary'/g) || []).length, 0, 'no separate Planetary tab');
assert.strictEqual((onyxx.match(/data-cosmic-section="settings"/g) || []).length, 1);
assert.strictEqual((onyxx.match(/data-cosmic-section="planetary"/g) || []).length, 0);

// Settings contained: model and voice picks stay inside Settings on main.
const settingsAt = index.indexOf('id="panel-settings"');
const planetaryAt = index.indexOf('id="panel-planetary"');
for (const id of ['model-picker', 'voice-picker', 'provider-select']) {
  const at = index.indexOf('id="' + id + '"');
  assert.ok(at > settingsAt && at < planetaryAt, id + ' only in Settings');
}

// Receipts collapsed: no open details on any of the three pages, and the
// main receipts index starts closed.
for (const [name, html] of Object.entries(pages)) {
  assert.ok(!/<details[^>]*\bopen\b/.test(html), name + ' receipts start collapsed');
}
assert.match(index, /<details class="receipts-index" id="receipts-index">/);

// Onyxx overview is the short story only. Spark and step signal counters
// are receipts in Eternity and Receipts, never removed, labels intact.
assert.strictEqual((onyxx.match(/data-section="overview math"/g) || []).length, 2,
  'overview keeps heartbeat head and grid only');
assert.strictEqual((onyxx.match(/data-section="math receipts"/g) || []).length, 4,
  'spark and step receipts in math and receipts');
assert.strictEqual((onyxx.match(/data-section="receipts math"/g) || []).length, 2,
  'respark receipts kept in receipts and math');
for (const id of ['spark-signal-applied', 'step-signal-applied', 'spark-steps']) {
  assert.ok(onyxx.includes('id="' + id + '"'), id + ' kept');
}
for (const label of ['SIMULATED', 'RECORDED', 'STALE', 'TEACHER_NOT_BEAST_VOICE']) {
  assert.ok(index.includes(label) || onyxx.includes(label) || live.includes(label), label);
}
assert.ok(index.includes('Your beasts') && onyxx.includes('Your beasts'));

// Phone polish rules live in the shared shell: duplicate rows scroll in
// one line, hero and demo shrink, status strip stays two columns, and
// the live-math planet sits behind readable text.
for (const rule of [
  '.galaxy-main .hero-actions{flex-wrap:nowrap;overflow-x:auto',
  '.galaxy-main .demo-path{font-size:13px',
  '.galaxy-main .bar textarea::placeholder{white-space:nowrap',
  '.galaxy-onyxx .topbar nav{flex-wrap:nowrap;overflow-x:auto',
  '.galaxy-onyxx .status-strip{grid-template-columns:repeat(2',
  '.galaxy-math .hero{min-height:0',
  '.galaxy-math .hero svg{opacity:.5',
  '.galaxy-main .hero-actions a.command-link{color:var(--galaxy-mint)',
]) {
  assert.ok(shell.includes(rule), 'shell rule ' + rule);
}
// Lazy preserved: no heavy module joins the first paint graph.
assert.ok(!/<script[^>]+(onyxx-ledger|onyxx-models|ort|onnx)/i.test(index));
assert.ok(!/rel="preload"[^>]+(onnx|wasm|glb|mp3)/i.test(index + onyxx + live));

console.log('visual polish contract ok');
