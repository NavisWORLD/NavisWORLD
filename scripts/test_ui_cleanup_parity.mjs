import {createHash} from 'node:crypto';
import {readFileSync as readDictionaryIndex} from 'node:fs';
const dictionaryCacheVersion = createHash('sha256').update(readDictionaryIndex(new URL('../docs/zeref-brain/lexicon/index.json',import.meta.url))).digest('hex').slice(0,16);
const wholeCacheVersion = createHash('sha256').update(readDictionaryIndex(new URL('../docs/zeref-brain/lexicon/catalog/index.json',import.meta.url))).digest('hex').slice(0,16);
import assert from 'node:assert';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const index = read('docs/index.html');
const onyxx = read('docs/onyxx-console.html');
const live = read('docs/live-math.html');
const consoleJs = read('docs/onyxx-console.js');

// No DOT naming anywhere in public HTML or JS. Visual dot classes and the
// shader dot product are not naming and stay.
function walk(dir) {
  return readdirSync(new URL('../' + dir, import.meta.url), { withFileTypes: true })
    .flatMap(e => e.isDirectory()
      ? (['vendor', 'ort'].includes(e.name) ? [] : walk(dir + '/' + e.name))
      : [dir + '/' + e.name]);
}
for (const file of walk('docs').filter(f => /\.(html|js|mjs)$/.test(f))) {
  const text = read(file);
  assert.doesNotMatch(text, /\bDOTs?\b/, 'DOT naming in ' + file);
  assert.doesNotMatch(text, /['"]dots['"]|showDots|My DOT|Your DOT/, 'dot store naming in ' + file);
}
for (const [name, text] of [['index', index], ['onyxx', onyxx], ['live', live], ['console', consoleJs]]) {
  assert.doesNotMatch(text, /—/, 'em dash in ' + name);
}

// Beast naming, create area reflects the light area.
for (const text of [index, onyxx, live]) assert.match(text, /Start a beast|Create a beast/);
for (const token of ['Your beasts', 'Create and talk', "card('Light'", 'Phos', '12D senses',
  'Signals · cond62', 'Spark 18-53 norm', 'Step 54-61 norm', 'HER54', 'Voice and model picks live in Settings',
  'Sample light', 'Sample sound', 'no raw kept', 'Voice seed', 'MEASURED', 'DERIVED', 'SIMULATED']) {
  assert.ok(live.includes(token), 'create light token ' + token);
}
// Legacy local beasts migrate, continuity preserved, folded records kept.
assert.match(live, /indexedDB\.open\('zeref-galaxy-v1',2\)/);
assert.match(live, /objectStore\('beasts'\)\.put\(c\.value,c\.key\)/);
assert.match(live, /function fold\(/);

// Live-math parity: every section and feature family present or linked.
for (const token of ["'Guide','Talk','Call','Create','Senses','Growth','Eternity','Receipts','Settings'",
  'Call Zeref', 'Autonomous loops', 'Teacher behind glass', 'TEACHER_NOT_BEAST_VOICE',
  'Dictionary', 'Door checks', 'Recollection', 'Hebbian weight', 'Landed lessons',
  'Training candidate', 'Onyxx freshness', 'STALE', 'Local CST skills',
  'Tim / Farnsworth', 'No live P2P', '22/24', 'Voice', 'Light and signals', 'Senses',
  'Device', 'Privacy', 'Advanced', 'Larger text', 'Infinite, bounded',
  'Unbounded total, bounded resident', 'dropped 0', 'Models', 'Zeref pinned · speaker',
  'Zeref growing', 'Teacher behind glass · TEACHER_NOT_BEAST_VOICE', 'Guest model · isolated',
  'never her voice', 'modelpick']) {
  assert.ok(live.includes(token), 'parity token ' + token);
}
// Settings plain, archive tucked collapsed, no nerd wall labels.
assert.doesNotMatch(live, /Device compute|Token cap|Consent &amp; accessibility|Consent & accessibility|Original Live Math|historical snapshot/);
assert.match(live, /<details id="legacy" hidden><summary>Advanced archive<\/summary>/);
assert.doesNotMatch(live, /<details id="legacy"[^>]* open/);

// Local skills integrated, historical receipt and Tim credit, no live P2P.
assert.equal((index.match(/id="planetary"/g) || []).length, 1);
assert.equal((onyxx.match(/data-section="system planetary"/g) || []).length, 1);
for (const text of [index, onyxx, live]) {
  assert.match(text, /Tim \/ Farnsworth/);
  assert.match(text, /shadow/i);
  assert.match(text, /no live P2P|No live P2P/);
  assert.doesNotMatch(text, /history is separate|credit .* held for Cory/);
}

// Cleanup: receipts and long copy collapsed, Onyxx opens on Overview not All.
assert.match(index, /<details class="receipts-index" id="receipts-index">/);
assert.doesNotMatch(index, /<details class="receipts-index"[^>]* open/);
assert.ok((index.match(/more-detail/g) || []).length >= 8, 'main long copy collapsed');
assert.ok((onyxx.match(/more-detail/g) || []).length >= 4, 'onyxx long copy collapsed');
assert.match(onyxx, /class="tab active" data-tab="overview"/);
assert.ok(consoleJs.includes('overviewTab.click()'));

// Lazy initial graph and routes preserved, voice controls kept.
assert.deepEqual([...index.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]),
  ['boot-guard.js?v=devicewire1-profile3-chatfirst4-continuity1-bio1-cloud1-empty1-gateway1-byok5-persistent-auth2-cf1-face1-body1-cloudsetup2-sense1-publicctx2-private1-sourceage1-sensorcloud1-tutor4-valley2-bodybio1-clue1-intent1-pinwire1-activity1', 'chat.js?v=devicewire1e-runner3-profile2-note1-loop46-chatfirst4-link1-continuity1-skill2-worker1-bio1-cloud1-parts1-focus1-pages1-range2-cloudturn3-auth2-body1-cf1-memory1-sense1-publicctx1-private1-sourceage1-sensorcloud1-category2-tutor2-vision1-teacher2-hfsplit1-cachefamily1-callturn1-valley2-teacherjump1-permsvoice1-notes1-cloudvision1-focus1-geom1-coach4-tutor3-livevision1-bodybio1-harness1-pocket3-tutor4-feedback1-garden1-timing1-trail4-span5-star6-river7-luna8-dictionary2-'+dictionaryCacheVersion+'-cooperative1-retention1-peer1-intent1-pinwire1-whole1-'+wholeCacheVersion+'-quick1-autotalk1-autorecall1-verbatim1-payloadproof1-lived1','zeref-avatar.mjs?v=3','zeref-permissions.mjs?v=4-face-body1-sourceage1-vision1-turn1-bottom1-cloudvision3-bodybio1-harness1-tutor4-clue1-intent1-pinwire1-activity1','zeref-live-measurements.mjs?v=4']);
assert.deepEqual([...onyxx.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]),
  ['onyxx-console.js?v=galaxy3e-runner3-loop46']);
for (const route of ['docs/index.html', 'docs/onyxx-console.html', 'docs/live-math.html',
  'docs/onyxx-her54.html', 'docs/thoughts.html', 'docs/universe-model.html',
  'docs/heartbeat-observatory.html', 'docs/robot/index.html', 'docs/zeref-brain/parity.html']) {
  assert.ok(existsSync(new URL('../' + route, import.meta.url)), 'route ' + route);
}
for (const id of ['mic', 'call-open', 'talk-voice-toggle', 'call-listen']) {
  assert.ok(index.includes('id="' + id + '"'), 'voice ' + id);
}
for (const id of ['call', 'voice', 'mic', 'send', 'beast']) {
  assert.ok(live.includes('id="' + id + '"'), 'live voice ' + id);
}
assert.match(index, /id="mouth-teacher-settings" data-open-section="teacher"/);
assert.match(index, /Browser turns do not retrain her pinned base weights/);
// DOM budget.
const tags = h => (h.match(/<[a-zA-Z]/g) || []).length;
assert.ok(tags(index) <= 750, 'index tags ' + tags(index));
assert.ok(tags(onyxx) <= 900, 'onyxx tags ' + tags(onyxx));
assert.ok(tags(live) <= 130, 'live tags ' + tags(live));
console.log('ui cleanup parity contract: PASS indexTags=' + tags(index) +
  ' onyxxTags=' + tags(onyxx) + ' liveTags=' + tags(live));
