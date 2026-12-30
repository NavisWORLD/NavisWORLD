import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [html, css, js, index, chatCss] = await Promise.all([
  readFile(new URL('../docs/onyxx-console.html', import.meta.url), 'utf8'),
  readFile(new URL('../docs/onyxx-console.css', import.meta.url), 'utf8'),
  readFile(new URL('../docs/onyxx-console.js', import.meta.url), 'utf8'),
  readFile(new URL('../docs/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../docs/chat.css', import.meta.url), 'utf8')
]);

assert.match(html, /Content-Security-Policy/);
assert.match(html, /onyxx-console\.css/);
assert.match(html, /onyxx-console\.js/);
assert.match(html, /id="refresh"/);
assert.match(html, /href="index\.html"/);
assert.match(index, /href="onyxx-console\.html"/);
assert.match(chatCss, /\.command-link/);

for (const id of [
  'connection-label','identity','pin','tick','chain','spark-steps','spark-gain',
  'energy','entropy','condition','physics-mode','study-count','appetite-count',
  'updates-count','learning-notice','growth-status','growth-attempts','growth-reviews','growth-review-rate','growth-trajectories','growth-source-coverage','growth-diversity','growth-note','sensor-mode','sensor-title','sensor-detail',
  'sensor-chips','teacher-status','teacher-detail','teacher-run-state','teacher-run-title','teacher-run-detail','training-run-state','training-run-title','training-run-detail','workflow','source-commit',
  'chain-head','weights-hash','generated','external-spark','updated'
]) assert.ok(html.includes('id="' + id + '"'), 'missing dashboard element: ' + id);

assert.match(js, /zeref-onyxx-layer-cycle\/v1/);
assert.match(js, /zeref-onyxx-live-meta\/v1/);
assert.match(js, /latest\.chain_verified === true/);
assert.match(js, /meta\.ledger && meta\.ledger\.verified === true/);
assert.match(js, /latest\.chain_head === meta\.chain_head/);
assert.match(js, /cache: 'no-store'/);
assert.match(js, /hebbian\.applied === true/);
assert.match(js, /study_hash/);
assert.match(js, /physical jobs/);
assert.match(js, /pulls\/1202/);
assert.match(js, /actions\/workflows\/zeref-idle-teachers\.yml\/runs/);
assert.match(js, /actions\/workflows\/zeref-continuous-learning-006\.yml\/runs/);
assert.match(js, /function runState\(run\)/);
assert.match(js, /refreshInterval = 300000/);
assert.doesNotMatch(js, /innerHTML/);
assert.match(css, /@media\(max-width:720px\)/);
assert.match(css, /@media\(max-width:390px\)/);
for (const id of [
  'diary-identity','pin-steps','pin-checkpoint','pin-release','pin-nll',
  'receipt-status','receipt-age','receipt-energy','receipt-spark',
  'ledger-list','ledger-status','exactly-once','heart-rate','heart-detail','heart-job',
  'autolearn-run-state','autolearn-run-title','autolearn-run-detail','her54-canvas','starfield'
]) assert.ok(html.includes('id="' + id + '"'), 'missing plugged-in element: ' + id);
assert.match(html, /bb-7f9c2a03/);
assert.match(js, /rawrphos-public-pin\.json/);
assert.match(js, /live\/zeref_pin_weights\.json/);
assert.match(js, /self-study-ledger\.jsonl/);
assert.match(js, /zeref-auto-learn\.yml\/runs/);
assert.match(js, /ibm-chsh-result-public\.json/);
assert.match(js, /TAIL_BYTES/);
assert.match(js, /tab-hidden/);
assert.doesNotMatch(html + css + js, /\u2014/);

assert.match(js, /AbortController/);
assert.match(js, /Promise\.allSettled/);
assert.match(html, /worker-src 'self' blob:/);
assert.match(index, /worker-src 'self' blob:/);
console.log('Onyxx Command static contract: PASS');

// Plain language revamp contract: help, god core/CNS, memory/storage,
// persistent settings, and Talk page start-here. Additive only.
const [chatJs] = await Promise.all([
  readFile(new URL('../docs/chat.js', import.meta.url), 'utf8')
]);
for (const id of ['cns-tick','cns-chain','cns-chain-detail','god-core-status','memory-ledger','memory-ledger-detail','memory-device','memory-device-detail','text-size','density','settings-reset'])
  assert.ok(html.includes('id="' + id + '"'), 'missing revamp element: ' + id);
assert.match(html, /data-tab="help"/);
assert.match(html, /What am I looking at\?/);
assert.match(html, /God core and CNS heartbeat/);
assert.match(html, /Memory and storage/);
assert.match(html, /No public god core feed is published/);
assert.match(html, /RECORDED/); assert.match(html, /SIMULATED/); assert.match(html, /STALE/);
assert.match(html, /no live quantum link/i);
assert.match(html, /heartbeat is an anchor, never learning/i);
assert.match(js, /onyxx-console-settings-v1/);
assert.match(js, /localStorage\.setItem\(SETTINGS_KEY/);
assert.match(js, /navigator\.storage\.estimate/);
assert.match(js, /data-goto-tab/);
assert.match(css, /body\.larger-text/); assert.match(css, /body\.compact/); assert.match(css, /\.help-grid/);
for (const id of ['composer-hint','text-size-toggle'])
  assert.ok(index.includes('id="' + id + '"'), 'missing Talk revamp element: ' + id);
assert.match(index, /Start here\./);
assert.match(index, /data-starter=/);
assert.match(index, /Enter sends/);
assert.match(index, /New here\? How talking, memory and labels work/);
assert.match(chatJs, /data-starter/);
assert.match(chatJs, /zeref-larger-text/);
assert.match(chatCss, /\.start-here/); assert.match(chatCss, /body\.larger-text/);
assert.doesNotMatch(index + chatJs + chatCss, /\u2014/);
console.log('Pages plain language revamp contract: PASS');

// Whole page revamp contract 2026-12-19: plain status cards, Live Math
// look, wake brain explainer, no model size block, cancel and resume.
const [modelsJs, policyJs, workerJs] = await Promise.all([
  readFile(new URL('../docs/onyxx-models.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../docs/onyxx-model-policy.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../docs/onyxx-model-worker.js', import.meta.url), 'utf8')
]);
for (const id of ['status-cards','rigetti-line','models-cancel'])
  assert.ok(index.includes('id="' + id + '"'), 'missing whole page element: ' + id);
for (const id of ['status','growth','spark-timer','shelf','brain','brain-line','brain-go','tab-talk','tab-zeref','tab-math','tab-create','tab-settings','panel-talk','panel-zeref','panel-math','panel-models','panel-settings','models-grid','models-progress','models-bar','models-status'])
  assert.ok(index.includes('id="' + id + '"'), 'kept element missing: ' + id);
assert.match(index, /Heartbeat and diary/);
assert.match(index, /Her pinned brain/);
assert.match(index, /World Spark/);
assert.match(index, /Reading shelf/);
assert.match(index, /RECORDED: a saved past result/);
assert.match(index, /SIMULATED: computed on a normal computer/);
assert.match(index, /MEASURED: from your device/);
assert.match(index, /STALE: old, with its age shown/);
assert.match(index, /Wake her brain on this device/);
assert.match(index, /First wake downloads her mouth once/);
assert.match(chatJs, /First wake downloads her mouth once,.*size/);
assert.match(chatJs, /first download uses about .*mb\(size\)/);
assert.match(index, /Models that are too large are refused before allocation/);
assert.match(index, /Cancel this load/);
assert.doesNotMatch(index, /Over device budget|conservative model-size budget/);
assert.match(chatJs, /plainAge/);
assert.match(chatJs, /updated .* minutes/);
assert.match(chatJs, /STALE: the heartbeat feed/);
assert.match(chatJs, /STALE: that simulator feed/);
assert.match(chatJs, /document\.hidden/);
assert.match(chatJs, /visibilitychange/);
assert.match(chatCss, /--gold:#f5cf6b/);
assert.match(chatCss, /--teal:#4fc4a8/);
assert.match(chatCss, /\.status-cards/);
assert.match(chatCss, /min-height:44px/);
assert.match(chatCss, /safe-area-inset-bottom/);
assert.match(modelsJs, /modelShelfOrder/);
assert.match(modelsJs, /cancelLoad/);
assert.match(modelsJs, /CHECKPOINT_KEY/);
assert.match(modelsJs, /generationQueue/);
assert.match(modelsJs, /Check smaller variants/);
assert.match(modelsJs, /Resume load/);
assert.match(modelsJs, /planModelPreflight/);
assert.match(policyJs, /above budget/);
assert.match(policyJs, /estimatePeakMB/);
assert.match(workerJs, /generationQueue/);
assert.doesNotMatch(index + chatJs + chatCss + modelsJs + policyJs + workerJs, /\u2014/);
console.log('Whole page revamp contract: PASS');

// Real chat separation contract: Talk is chat only, Info holds explanation,
// Settings holds voice, call is full screen with measured opt-in numbers.
for (const id of ['tab-info','panel-info','call-open','mic','starter-wrap','live-math-novelties','settings-voice','voice-toggle','voice-picker','voice-rate','voice-pitch','call-screen','call-listen','call-camera','call-end'])
  assert.ok(index.includes('id="' + id + '"'), 'missing real chat element: ' + id);
assert.ok(index.indexOf('id="card-diary"') > index.indexOf('id="panel-info"'));
assert.ok(index.indexOf('class="start-here"') > index.indexOf('id="panel-info"'));
assert.ok(index.indexOf('id="brain-go"') < index.indexOf('id="log"'));
assert.match(index, /Token Infinity folding/);
assert.match(index, /dropped turns stay 0/);
assert.match(index, /borrowed mouth/);
assert.match(chatJs, /speechSynthesis/);
assert.match(chatJs, /SpeechRecognition/);
assert.match(chatJs, /getUserMedia/);
assert.match(chatJs, /MEASURED on this device/);
assert.match(chatJs, /Mic dictation is Unavailable/);
assert.doesNotMatch(index + chatJs, /location\.(reload|assign|replace)\s*\(/);
console.log('Real chat voice contract: PASS');

// Onyxx fix contract: ledger rotation manifest counters, cadence stale
// honesty, partial render when one primary feed is missing.
for (const id of ['growing-cycles','growing-cycles-detail','growing-segments','growing-segments-detail','growing-bytes','growing-bytes-detail','cadence-status','cadence-detail'])
  assert.ok(html.includes('id="' + id + '"'), 'missing growing counter element: ' + id);
assert.match(js, /onyxx-ledger-manifest\.json/);
assert.match(js, /zeref-onyxx-ledger-manifest\/v1/);
assert.match(js, /renderLedgerManifest/);
assert.match(js, /PARTIAL FEED/);
assert.match(js, /stale_after_s/);
assert.match(js, /expected every/);
assert.match(js, /Heartbeat cycles are anchors, never counted as learning/);
assert.doesNotMatch(js, /if \(!latest \|\| !meta\) throw/);
assert.doesNotMatch(js, /2 \* 3600000/);
console.log('Onyxx rotation cadence partial contract: PASS');

// Lane D refresh contract: zero reload calls in shipped page code,
// peak count, boot dedupe, stale MEASURED guard, counter source labels,
// pollers pause hidden, sender never fakes a submission.
import { readFileSync as readLaneD } from 'node:fs';
const laneD = {};
for (const name of ['chat.js','boot-guard.js','onyxx-models.mjs','onyxx-providers.mjs','onyxx-sender.mjs','onyxx-her54.js','onyxx-console.js','index.html'])
  laneD[name] = readLaneD(new URL('../docs/' + name, import.meta.url), 'utf8');
for (const [name, text] of Object.entries(laneD)) {
  assert.doesNotMatch(text, /location\.(reload|assign|replace)\s*\(/, name + ' must never reload');
  assert.ok(!text.includes('\u2014'), name + ' must not contain em dashes');
}
assert.match(laneD['boot-guard.js'], /peakCount/);
assert.match(laneD['chat.js'], /freshSensorSummary/);
assert.match(laneD['chat.js'], /window\.__onyxxPhysicsRuntime\?\.freshSenses/);
assert.match(await readFile(new URL('../docs/zeref-device-sense.mjs',import.meta.url),'utf8'), /age\(now,sender\?\.updatedAt,5000\)/);
assert.match(laneD['chat.js'], /s\.sight\.gazeX/);
assert.doesNotMatch(laneD['chat.js'], /gaze ' \+ s\.gazeX/);
assert.match(laneD['chat.js'], /PARTIAL source: corpus manifest unavailable/);
assert.match(laneD['chat.js'], /let lastWakeRefresh = Date\.now\(\)/);
assert.match(laneD['onyxx-models.mjs'], /cancelled\(\)/);
assert.match(laneD['onyxx-sender.mjs'], /Nothing is submitted yet/);
assert.match(laneD['onyxx-sender.mjs'], /blocked the GitHub issue window/);
assert.match(laneD['onyxx-her54.js'], /if \(!document\.hidden\) poll\(\)/);
assert.match(laneD['onyxx-console.js'], /delta < -60000/);
console.log('Lane D refresh and labels contract: PASS');

// Lane 4 real growth contract 2026-12-21: source counters, dictionary
// coverage, Rawrphos (QC67) pin vs browser manifest reconcile, sensor
// values with labels, stale never green, bounded secondary fetch budget.
for (const id of ['counter-total','counter-lessons','counter-clean','counter-dictionary','counter-hebbian','counter-vocab','growth-counters-age','model-name','model-pin-step','model-served-step','model-match','model-features','model-decoding','model-reconcile-state','model-note'])
  assert.ok(html.includes('id="' + id + '"'), 'missing real growth element: ' + id);
assert.match(html, /Rawrphos \(QC67\)/);
assert.doesNotMatch(html, /RAWRPHØS/);
assert.match(js, /evidence\/zeref-lessons-006\/manifest\.json/);
assert.match(js, /evidence\/zeref-dictionary-shelf\/manifest\.json/);
assert.match(js, /evidence\/zeref-talk-lessons\/dialogue\.jsonl/);
assert.match(js, /zeref-brain\/manifest\.json/);
assert.match(js, /countLines/);
assert.match(js, /whole dictionary not ingested|Whole dictionary ingested/);
assert.match(js, /MISMATCH/);
assert.match(js, /old 14,000 step baseline/);
assert.match(js, /Range: 'bytes=-'/);
assert.match(js, /appetiteThrottled/);
assert.match(js, /1800000/);
assert.match(js, /due\('run-' \+ prefix, 900000\)/);
assert.match(js, /consistent && cycleFresh \? 'live'/);
assert.match(js, /SIMULATED heartbeat-derived, not physical/);
assert.doesNotMatch(js, /his diary/);
assert.match(css, /connection\[data-state=stale\]/);
for (const id of ['grow-dictionary','grow-served'])
  assert.ok(index.includes('id="' + id + '"'), 'missing Talk growth element: ' + id);
assert.match(index, /Rawrphos \(QC67\)/);
assert.doesNotMatch(index, /RAWRPHOS/);
assert.match(chatJs, /zeref-dictionary-shelf\/manifest\.json/);
assert.match(chatJs, /lessons-006 \+ /);
assert.match(chatJs, /matches pin/);
// Dictionary coverage numerator contract 2026-12-23: coverage pairs
// landed_in_whole_set with the whole total on Talk and Onyxx. Shelf
// entries include words outside the named whole set, so entries over
// whole total must never be shown as the coverage fraction.
assert.match(chatJs, /cov\.landed_in_whole_set\.toLocaleString/);
assert.doesNotMatch(chatJs, /dict\.entries\.toLocaleString\('en-US'\) \+ ' \/ '/);
assert.match(js, /landedWhole\.toLocaleString\(\) \+ ' \/ ' \+ wholeTotal/);
assert.doesNotMatch(js, /counter-dictionary', entries/);
console.log('Lane 4 real growth and Rawrphos contract: PASS');

// HF registry contract 2026-12-21 night: counts rendered from the Beast
// main registry source with read timestamp, summary cross-check, no
// hardcoded green, source age unknown stated plainly.
for (const id of ['registry-total','registry-implemented','registry-partial','registry-null','registry-dead','registry-revision','registry-age','registry-list'])
  assert.ok(html.includes('id="' + id + '"'), 'missing registry element: ' + id);
assert.match(js, /models\/qc67\/guidelines\/registry\.json/);
assert.match(js, /renderRegistry/);
assert.match(js, /summaryAgrees/);
assert.match(js, /source has no timestamp, age unknown, not shown fresh/);
assert.match(js, /No count is guessed and nothing is shown green/);
assert.doesNotMatch(js, /registry-(total|implemented|partial|null|dead)'[^)]*'\d/);
console.log('HF registry render contract: PASS');

// Prime-spectral and catechism contract 2026-12-22: counters counted on
// the page from the Beast main receipt and ledger sources, labels exact,
// gate unconditioned stated, no hardcoded counts, misses shown as misses.
for (const id of ['prime-label','prime-phi','prime-bias','prime-state','prime-decay','prime-receipt','catechism-runs','catechism-door','catechism-recollection','catechism-loop','prime-catechism-age','prime-catechism-note'])
  assert.ok(html.includes('id="' + id + '"'), 'missing prime/catechism element: ' + id);
assert.match(js, /evidence\/zeref-prime-spectral\/receipt\.json/);
assert.match(js, /evidence\/zeref-catechism\/ledger\.jsonl/);
assert.match(js, /renderPrimeCatechism/);
assert.match(js, /gate stays unconditioned/);
assert.match(js, /TEACHER_NOT_BEAST_VOICE/);
assert.match(js, /not talking reliably, and not awake/);
assert.doesNotMatch(js, /(prime-phi|prime-bias|catechism-runs|catechism-door)'[^)]*'\d/);
console.log('Prime-spectral and catechism render contract: PASS');

// Public Talk loop counters 2026-12-22: turns, admission, stranded and
// talk Hebbian step counted on the page from data branch sources.
for (const id of ['counter-talk-turns','counter-talk-admission','counter-talk-hebbian'])
  assert.ok(html.includes('id="' + id + '"'), 'missing talk loop element: ' + id);
assert.match(js, /zeref-talk-lessons\/zeref\/instruct-turns\.jsonl/);
assert.match(js, /zeref-talk-lessons\/zeref\/talk-lessons-ledger\.jsonl/);
assert.match(js, /zeref-talk-lessons\/zeref\/talk-hebbian-state\.json/);
assert.match(js, /rejected quality/);
assert.match(html, /onyxx-console\.js\?v=galaxy3/);
assert.match(js, /runs\?per_page=1&branch=main/);
assert.doesNotMatch(js, /(counter-talk-turns|counter-talk-admission|counter-talk-hebbian)'[^)]*'\d/);
console.log('Public Talk loop counters contract: PASS');
assert.match(js, /prime vector/);
assert.match(js, /serving mouth/);
assert.match(js, /Two different wires/);
assert.doesNotMatch(js, /mouth not wired yet|remaining wire is the cond54 bank/);
assert.match(js, /due\('respark', 300000\)/);
assert.match(js, /deadline covers the body/);

// Step signal card contract: condition62 slots 54-61 counters,
// canonical labels, manifest-driven columns note, frozen per turn.
for (const id of ['step-signal-applied','step-signal-detail','step-signal-vector','step-signal-counters','step-signal-age','step-signal-labels','step-signal-columns','step-signal-age-tag'])
  assert.ok(html.includes('id="' + id + '"'), 'missing step signal element: ' + id);
assert.match(js, /meta\.step_signal/);
assert.match(js, /stepModule\.evaluateStepSignal/);
assert.match(js, /sparkModule\.evaluateSparkSignal/);
assert.match(js, /signalConsistent/);
assert.match(html, /STEP SIGNAL \/ CONDITION62 SLOTS 54-61/);
assert.match(html, /runner slots are RECORDED-derived/);
assert.match(html, /frozen per turn, not per-token dynamic/);
assert.match(js, /step_slots_54_61_live/);
assert.match(js, /spark_slots_18_53_live/);
assert.ok(!html.includes('Columns 18-53 are zero until'), 'fixed zero-column claim gone from console');
assert.ok(!js.includes('Columns 18-53 are zero until'), 'fixed zero-column claim gone from console js');
console.log('Onyxx step signal card contract: PASS');
