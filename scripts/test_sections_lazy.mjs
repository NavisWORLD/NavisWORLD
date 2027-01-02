import {createHash} from 'node:crypto';
import {readFileSync as readDictionaryIndex} from 'node:fs';
const dictionaryCacheVersion = createHash('sha256').update(readDictionaryIndex(new URL('../docs/zeref-brain/lexicon/index.json',import.meta.url))).digest('hex').slice(0,16);
const wholeCacheVersion = createHash('sha256').update(readDictionaryIndex(new URL('../docs/zeref-brain/lexicon/catalog/index.json',import.meta.url))).digest('hex').slice(0,16);
import assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const index = read('docs/index.html');
const chat = read('docs/chat.js');
const boot = read('docs/boot-guard.js');
const ledger = read('docs/onyxx-ledger.js');
const onyxx = read('docs/onyxx-console.html');
const consoleJs = read('docs/onyxx-console.js');
const sections = ['Guide','Talk','Create','Senses','Growth','Eternity','Receipts','Settings'];

// Section navigation: nine plain sections on both pages.
for (const name of sections) {
  assert.match(index, new RegExp('data-section="' + name.toLowerCase() + '"[^>]*>' + name + '( beast)?<'), 'index section ' + name);
  assert.match(onyxx, new RegExp('>' + name + '( a beast| beast)?<'), 'onyxx section ' + name);
}
assert.match(index, /class="section-bar tabs"/); assert.match(onyxx, /class="section-bar"/);
assert.match(chat, /__zerefOpenSection/);
for (const alias of ['guide','create','senses','growth','eternity','planetary','receipts']) {
  assert.match(chat, new RegExp(alias + ": \\['"), 'hash alias ' + alias);
}

// Route preservation: every inventoried page and panel still resolves.
for (const route of ['docs/index.html','docs/onyxx-console.html','docs/onyxx-her54.html','docs/thoughts.html','docs/universe-model.html','docs/heartbeat-observatory.html','docs/robot/index.html','docs/zeref-brain/parity.html','docs/zeref-brain/manifest.json']) {
  assert.ok(existsSync(new URL('../' + route, import.meta.url)), 'route kept ' + route);
}
for (const id of ['tab-talk','tab-info','tab-zeref','tab-math','tab-create','tab-settings','tab-planetary','panel-talk','panel-info','panel-zeref','panel-math','panel-models','panel-settings','panel-planetary','senses','call-screen','create-continuant','receipts-index','planetary']) {
  assert.match(index, new RegExp('id="' + id + '"'), 'index id kept ' + id);
}
for (const tab of ['all','overview','learning','math','senses','system','help','planetary']) {
  assert.match(onyxx, new RegExp('data-tab="' + tab + '"'), 'onyxx tab kept ' + tab);
}
for (const href of ['onyxx-console.html','onyxx-her54.html','thoughts.html','universe-model.html','heartbeat-observatory.html','robot/','zeref-brain/parity.html']) {
  assert.ok(index.includes('href="' + href + '"'), 'guide link ' + href);
}

// Lazy loading: heavy modules are not in the initial graph.
const indexScripts = [...index.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]);
assert.deepEqual(indexScripts, ['boot-guard.js?v=devicewire1-profile3-chatfirst4-continuity1-bio1-cloud1-empty1-gateway1-byok5-persistent-auth2-cf1-face1-body1-cloudsetup2-sense1-publicctx2-private1-sourceage1-sensorcloud1-tutor4-valley2-bodybio1-clue1-intent1-pinwire1-activity1','chat.js?v=devicewire1e-runner3-profile2-note1-loop46-chatfirst4-link1-continuity1-skill2-worker1-bio1-cloud1-parts1-focus1-pages1-range2-cloudturn3-auth2-body1-cf1-memory1-sense1-publicctx1-private1-sourceage1-sensorcloud1-category2-tutor2-vision1-teacher2-hfsplit1-cachefamily1-callturn1-valley2-teacherjump1-permsvoice1-notes1-cloudvision1-focus1-geom1-coach4-tutor3-livevision1-bodybio1-harness1-pocket3-tutor4-feedback1-garden1-timing1-trail4-span5-star6-river7-luna8-dictionary2-'+dictionaryCacheVersion+'-cooperative1-retention1-peer1-intent1-pinwire1-whole1-'+wholeCacheVersion+'-quick1-autotalk1-autorecall1-verbatim1-payloadproof1-lived1','zeref-avatar.mjs?v=3','zeref-permissions.mjs?v=4-face-body1-sourceage1-vision1-turn1-bottom1-cloudvision3-bodybio1-harness1-tutor4-clue1-intent1-pinwire1-activity1','zeref-live-measurements.mjs?v=4'], 'index initial scripts Talk only');
assert.doesNotMatch(index, /<script[^>]+(onyxx-ledger|onyxx-models|onyxx-voice|moonwraith|ort|onnx)/i);
const onyxxScripts = [...onyxx.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]);
assert.deepEqual(onyxxScripts, ['onyxx-console.js?v=galaxy3e-runner3-loop46'], 'onyxx initial scripts core only');
assert.match(onyxx, /data-lazy-voice="onyxx-voice\.mjs/);
assert.match(consoleJs, /import\('\.\/onyxx-voice\.mjs\?v=sections1'\)/);
assert.match(consoleJs, /pointerdown', loadVoice/);
// Desktop idle loads presence only, never every group at once.
assert.doesNotMatch(boot, /Object\.keys\(groups\)\.forEach\(loadGroup\)/);
assert.match(boot, /loadGroup\('presence'\)/);
assert.match(boot, /ledger: \['onyxx-ledger\.js\?v=sections1'\]/);
assert.match(boot, /'tab-info': 'ledger'/);
assert.match(ledger, /openPanel/);
// Onyxx secondary receipts run one at a time, bit by bit.
assert.match(consoleJs, /const secondary = \[/);
assert.match(consoleJs, /for \(const step of secondary\)/);
assert.doesNotMatch(consoleJs, /Promise\.allSettled\(\[renderTeacher/);
// No eager heavy assets, public soundtrack intentionally retired.
assert.doesNotMatch(index, /<audio id="song"|id="play-song"|zeref-song\.mp3/);
assert.doesNotMatch(index, /rel="preload"[^>]+(onnx|wasm|glb|mp3)/i);

// Voice everything, gesture only, borrowed mouth, honest Unavailable.
for (const id of ['mic','call-open','talk-voice-toggle','voice-toggle','voice-test','voice-stop','call-listen']) {
  assert.match(index, new RegExp('id="' + id + '"'), 'voice control ' + id);
}
assert.ok((index.match(/data-voice-read=/g) || []).length >= 4, 'voice read in guide create planetary receipts');
assert.match(chat, /borrowed mouth/); assert.match(chat, /Unavailable in this browser/);
for (const id of ['onyxx-voice-speak','onyxx-voice-stop','onyxx-voice-listen','onyxx-sight-toggle','onyxx-sound-toggle']) {
  assert.match(onyxx, new RegExp('id="' + id + '"'), 'onyxx voice control ' + id);
}

// Receipts collapsed, local skill layer integrated, create path clear.
assert.match(index, /<details class="receipts-index" id="receipts-index">/);
assert.doesNotMatch(index, /<details class="receipts-index"[^>]* open/);
assert.match(index, /Integrated in Talk/); assert.match(index, /No live P2P runs here/);
assert.match(onyxx, /Historical SHADOW/); assert.match(onyxx, /no live P2P/);
assert.match(index, /Start a beast/); assert.match(onyxx, /Start a beast/); assert.match(index, /never a merged mind/);
assert.match(index, /TEACHER_NOT_BEAST_VOICE/);

// DOM node budget, bounded resident first paint.
const tags = html => (html.match(/<[a-zA-Z]/g) || []).length;
assert.ok(tags(index) <= 750, 'index DOM budget ' + tags(index));
assert.ok(tags(onyxx) <= 900, 'onyxx DOM budget ' + tags(onyxx));

// Installed app is scoped to this repository, with valid actual icon sizes.
const app=JSON.parse(read('docs/manifest.webmanifest'));
assert.equal(app.display,'standalone'); assert.equal(app.start_url,'./'); assert.equal(app.scope,'./');
assert.match(index, /rel="manifest" href="manifest.webmanifest"/);
assert.match(index, /rel="apple-touch-icon" href="zeref-app-192.png"/);
for(const icon of app.icons){
  const png=readFileSync(new URL('../docs/'+icon.src,import.meta.url));
  assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),icon.sizes);
}
// No em dashes in the changed surfaces.
for (const [name, text] of [['index',index],['chat',chat],['boot',boot],['onyxx',onyxx],['console',consoleJs]]) {
  assert.doesNotMatch(text, /—/, 'no em dash in ' + name);
}
console.log('sections lazy contract: PASS indexTags=' + tags(index) + ' onyxxTags=' + tags(onyxx));

// Keep one singleton provider across all lazy entry points and the model shelf.
const providersUrl = boot.match(/onyxx-providers\.mjs\?v=[a-z0-9-]+/)[0];
assert.ok(read("docs/chat.js").includes(providersUrl));
assert.ok(read("docs/onyxx-models.mjs").includes(providersUrl));

assert.ok(read("docs/call-world.mjs").includes(providersUrl));
assert.ok(read("docs/zeref-bio/cloud-vision-teacher.mjs").includes(providersUrl));
