import json
import subprocess
import urllib.error
import urllib.request
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1] / "docs"
PORT = 4173
errors = []


# Expected brain pin comes from the live pin file, not a literal: the pin
# moves, and a hardcoded step goes stale and fails the next promotion.
# This does not promote any pin; it checks the served brain matches the
# repo's own pin file.
PIN_URL = "https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/apps/beastbox-cloud/lib/rawrphos-public-pin.json"


def fetch_expected_pin():
    # raw.githubusercontent.com intermittently answers 503
    # "Backend.max_conn reached" under load (Profile checks runs
    # 51691494947 and 51710815558 died on exactly that, single-shot).
    # Retry transient failures with bounded backoff; a pin that never
    # loads, or loads without an integer training_steps, still fails
    # the check closed.
    delays = [2, 5, 10, 20, 30]
    for attempt in range(len(delays) + 1):
        try:
            pin = json.loads(urllib.request.urlopen(PIN_URL, timeout=30).read())
            step = pin["training_steps"]
            if not isinstance(step, int) or isinstance(step, bool) or step < 1:
                raise AssertionError(f"live pin training_steps invalid: {step!r}")
            return step
        except urllib.error.HTTPError as error:
            if error.code != 429 and error.code < 500:
                raise
            last_error = error
        except urllib.error.URLError as error:
            last_error = error
        if attempt < len(delays):
            time.sleep(delays[attempt])
    raise AssertionError(f"live pin fetch failed after retries: {last_error}")


EXPECTED_PIN = fetch_expected_pin()


class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *_args):
        pass


server = ThreadingHTTPServer(("127.0.0.1", PORT), QuietHandler)
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()

try:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        context = browser.new_context()
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("requestfailed", lambda request: errors.append("request failed: " + request.url + " :: " + str(request.failure)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        page.route("https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/zeref/live.json*",
                   lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps({"fetched_at": "test", "heartbeat": {}, "diary": {}, "spark": {}, "brain": {}})))
        page.route("https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/zeref/feed/status.json*",
                   lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps({"approved": 0, "pending": 0})))
        # The live Onyxx cycle is published by the separate Beast Box workflow.
        # Keep this browser contract deterministic and offline by serving a
        # matched, hash-chain-verified latest/meta pair to all three page modules.
        cycle_fixture = {
            "schema": "zeref-onyxx-layer-cycle/v1",
            "chain_verified": True,
            "tick": 1,
            "chain_seq": 1,
            "chain_head": "a" * 64,
            "world_spark": {
                "info": {"steps": 100, "p": 0.75, "activity": 0.04, "spark_max_abs": 0.2},
                "state_sha256": "b" * 64,
            },
            "her54": {
                "output_condition54": [0.1] * 54,
                "energy_measured": 1.2,
                "energy_deterministic": 1.19,
                "entropy54": 3.4,
                "polarity_entropy8": 2.0,
            },
            "onyxx_sensors": None,
            "sensor_simulation": {
                "schema": "zeref-heartbeat-sensorium/v1",
                "mode": "simulated-heartbeat",
                "tick": 1,
                "channels": ["flow_rate", "thermal_gradient", "magnetic_drift"],
                "values": {"flow_rate": 0.558, "thermal_gradient": 0.472, "magnetic_drift": 0.508},
                "device_measurements": False,
            },
        }
        meta_fixture = {
            "schema": "zeref-onyxx-live-meta/v1",
            "ledger": {"verified": True},
            "generated_at_utc": "2026-12-17T00:00:00Z",
            "tick": 1,
            "chain_seq": 1,
            "chain_head": "a" * 64,
            "world_spark": {"steps": 100, "gain_p": 0.75, "activity": 0.04, "max_abs": 0.2},
            "her54": {
                "energy_measured": 1.2,
                "energy_deterministic": 1.19,
                "entropy54": 3.4,
                "polarity_entropy8": 2.0,
                "condition54_max_abs": 0.1,
            },
            "sensor_status": "simulated_heartbeat",
            "sensor_simulation": {
                "schema": "zeref-heartbeat-sensorium/v1",
                "mode": "simulated-heartbeat",
                "tick": 1,
                "channels": ["flow_rate", "thermal_gradient", "magnetic_drift"],
                "device_measurements": False,
            },
        }
        page.route("https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-latest.json*",
                   lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(cycle_fixture)))
        page.route("https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-onyxx-layer/zeref/onyxx-meta.json*",
                   lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(meta_fixture)))
        # The deliberately old branch fixture also exercises head lookup.
        page.route("https://api.github.com/repos/NavisWORLD/The-beast-box-/git/ref/heads/zeref-onyxx-layer*",
                   lambda route: route.fulfill(status=200, content_type="application/json", body="{}"))
        # Independent runner data branch is optional before owner-box activation.
        page.route("https://api.github.com/repos/NavisWORLD/The-beast-box-/git/matching-refs/heads/zeref-runner-heartbeat*",
                   lambda route: route.fulfill(status=200, content_type="application/json", body="[]"))
        # The page also reads these live raw URLs on load (chat status /
        # learning chips, ledger receipt). Left unrouted, a transient
        # raw.githubusercontent.com 503 ("Backend.max_conn reached")
        # surfaces as a browser console error and fails this contract
        # even though the page labels the source unavailable (run
        # 51705661971: one 503 per page load). Serve matched fixtures
        # like the routes above; the real pin, manifest and HER54
        # receipt are still verified from their own sources in this
        # script and the parity steps.
        # During staged rollout the existing spark feed is available but
        # old writer has not yet advertised a cond62 pointer. The browser
        # must keep its honest carrier without requesting a missing file.
        page.route("https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-spark/zeref/latest.json*",
                   lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps({
                       "schema":"zeref-spark-latest/v1", "beast_id":"bb-deada969",
                       "target":"rigetti.sim.qvm", "simulated":True, "tick":1, "hash":"a"*64})))
        page.route("https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/zeref-diary/zeref/latest.json*",
                   lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps({"tick": 1, "last_tick_at": "2026-12-17T00:00:00Z", "recent": []})))
        page.route("https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/apps/beastbox-cloud/lib/rawrphos-public-pin.json*",
                   lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps({"training_steps": EXPECTED_PIN})))
        page.route("https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-talk-lessons/dialogue.jsonl*",
                   lambda route: route.fulfill(status=200, content_type="text/plain", body=json.dumps({"topic": "test fixture", "provenance": {"teacher_model": "test", "teacher_review_passed": True}, "assistant": "test fixture"}) + "\n"))
        page.route("https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-lessons-006/manifest.json*",
                   lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps({"train_rows": 1, "date": "2026-12-17"})))
        page.route("https://raw.githubusercontent.com/NavisWORLD/The-beast-box-/main/evidence/zeref-dictionary-shelf/manifest.json*",
                   lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps({"entries": 1, "coverage": {"whole_set_total": 1, "landed_in_whole_set": 1, "coverage_percent": 100.0}})))
        page.route("https://raw.githubusercontent.com/NavisWORLD/NavisWORLD/main/docs/live/zeref_pin_weights.json*",
                   lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps({"measurement": {}, "phase2": {}})))
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="networkidle", timeout=60000)
        # Bit by bit: the Onyxx ledger loads on the Math tap, never at
        # Talk first paint. Take the real user path, then read it.
        page.click('#habit-explore')
        page.wait_for_selector('#explore-sheet[open]')
        if page.locator('#explore-sheet details').get_attribute('open') is None:
            page.locator('#explore-sheet details > summary').click()
        page.click('#explore-sheet [data-open-section="eternity"]')
        page.wait_for_function("() => document.getElementById('ledger-sensors').textContent.includes('simulated from heartbeat')", timeout=60000)
        sensorium_line = page.locator("#ledger-sensors").inner_text()
        if "simulated from heartbeat" not in sensorium_line or "flow_rate 0.558" not in sensorium_line:
            raise AssertionError("Onyxx page did not display the simulated heartbeat sensorium values: " + sensorium_line)
        cycle_fixture["onyxx_sensors"] = {"sight": {"brightness": 0.75}, "sound": None}
        page.reload(wait_until="networkidle", timeout=60000)
        page.click('#habit-explore')
        page.wait_for_selector('#explore-sheet[open]')
        if page.locator('#explore-sheet details').get_attribute('open') is None:
            page.locator('#explore-sheet details > summary').click()
        page.click('#explore-sheet [data-open-section="eternity"]')
        page.wait_for_function("() => document.getElementById('ledger-sensors').textContent.includes('hybrid')", timeout=60000)
        hybrid_line = page.locator("#ledger-sensors").inner_text()
        if "hybrid" not in hybrid_line or "flow_rate" not in hybrid_line:
            raise AssertionError("Onyxx page did not distinguish measured and simulated channels: " + hybrid_line)

        result = page.evaluate("""async (replay) => {
          const manifestResponse = await fetch('./zeref-brain/manifest.json', { cache: 'no-store' });
          if (!manifestResponse.ok) throw new Error('browser manifest HTTP ' + manifestResponse.status);
          const manifest = await manifestResponse.json();
          const receiptResponse = await fetch('./live/zeref_pin_weights.json', { cache: 'no-store' });
          if (!receiptResponse.ok) throw new Error('HER54 receipt HTTP ' + receiptResponse.status);
          const receipt = await receiptResponse.json();
          if (manifest.schema !== 'zeref-browser-brain-v1') throw new Error('wrong model manifest schema');
          if (receipt.schema !== 'onyxx-her54-receipt/v1') throw new Error('wrong HER54 receipt schema');
          if (!Number.isInteger(manifest.provenance.training_steps) || manifest.provenance.training_steps < 1) throw new Error('browser manifest step invalid');
          if (manifest.dims.state_width !== 54) throw new Error('model state width is not 54');
          if (manifest.onnx.dtype !== 'float32') throw new Error('model dtype is not float32');
          const brainModule = await import('./zeref-brain/brain.mjs');
          // modelBytes is the production fetch path: it downloads each same-origin
          // chunk once, verifies each chunk and the aggregate SHA-256, and returns
          // the verified buffer. Do not fetch the 96 MB model a second time here;
          // the duplicate pass can exhaust Chromium's memory and reset the local
          // static server connection before the real loader gets its turn.
          let model;
          try {
            model = await brainModule.modelBytes(manifest, () => {}, { useCache: false });
          } catch (error) {
            const requests = performance.getEntriesByType('resource').filter(x => x.name.includes('zeref-step')).map(x => ({name:x.name, duration:x.duration, transferSize:x.transferSize}));
            throw new Error('production model download failed: ' + String(error) + '; requests: ' + JSON.stringify(requests));
          }
          const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', model.buf)), b => b.toString(16).padStart(2, '0')).join('');
          if (model.buf.byteLength !== manifest.onnx.bytes || digest !== manifest.onnx.sha256) {
            throw new Error('production modelBytes returned an invalid ONNX buffer');
          }
          const ort = brainModule.ort;
          const session = await ort.InferenceSession.create(model.buf, {
            executionProviders: ['wasm'],
            graphOptimizationLevel: 'disabled',
            executionMode: 'sequential',
            enableCpuMemArena: false
          });
          const inputNames = session.inputNames || [];
          const outputNames = session.outputNames || [];
          for (const name of ['ids', 'pk', 'pv', 'ps', 'fast']) {
            if (!inputNames.includes(name)) throw new Error('ONNX runtime input missing: ' + name + ' (' + JSON.stringify(inputNames) + ')');
          }
          for (const name of ['logits', 'nk', 'nv', 'ns', 'nfast']) {
            if (!outputNames.includes(name)) throw new Error('ONNX runtime output missing: ' + name + ' (' + JSON.stringify(outputNames) + ')');
          }
          if (manifest.dims.state_width !== 54) throw new Error('state tensor width is not 54');
          // Archived public cycle replay, at its original clock. This is
          // never a live freshness claim or a write to adaptive memory.
          let signalReplay = null;
          if (inputNames.includes('condition62')) {
            const core = await import('./zeref-brain/core.mjs');
            const { assembleCondition62 } = await import('./zeref-brain/conditioning.mjs');
            const { evaluateSparkSignal } = await import('./zeref-brain/spark-signal.mjs');
            const { evaluateStepSignal } = await import('./zeref-brain/step-signal.mjs');
            const at = Date.parse(replay.generated_at_utc);
            // Reconstruct the identity of the archived producer, not the
            // mutable model manifest of the current deployment. A historical
            // replay must still reproduce exactly after any pin promotion.
            const archived = replay.step_signal.counters;
            const archiveManifest = {
              provenance: { training_steps: archived.pin_step, cycle: archived.cycle },
              ledger_accounting: { S_taught_lessons: archived.lessons },
              conditioning: manifest.conditioning,
            };
            const clock = { nowMs: at, publishedAtMs: at, manifest: archiveManifest };
            const spark = evaluateSparkSignal(replay.spark_signal, clock);
            const step = evaluateStepSignal(replay.step_signal, clock);
            // Separately exercise the actual serving guard. Foreign round
            // slots must be zero and independent fresh runner slots preserved.
            const serving = evaluateStepSignal(replay.step_signal, {...clock, manifest});
            if (manifest.provenance.training_steps !== archived.pin_step) {
              if (serving.source !== 'served_manifest_pin_mismatch' ||
                  serving.counters.pin_step !== manifest.provenance.training_steps ||
                  [5,6].some(i => serving.mask8[i] || serving.vector8[i] !== 0) ||
                  [2,3,4].some(i => serving.mask8[i] !== step.mask8[i] || serving.vector8[i] !== step.vector8[i])) {
                throw Error('foreign pin guard failed in browser replay');
              }
            }
            const built = assembleCondition62({
              her54: replay.vector62.slice(0,18).concat(Array(36).fill(0)),
              sparkEvaluation: spark, stepEvaluation: step, nowMs: at });
            if (built.vector62.some((v,i) => v !== replay.vector62[i])
                || !built.presentMask.every(Boolean)) throw Error('replay differs from producer');
            const tokenizer = await brainModule.verifiedTokenizer(manifest);
            const ids = tokenizer.encode(core.formatPrompt([{role:'user',content:'Hello there.'}]),true);
            const opts = { conditioning: manifest.conditioning, initialCondition: built.vector62,
              conditionSparkSignal: spark, conditionStepSignal: step, loop46:manifest.loop46??null };
            // Always start with identical zero caches. Observe raw logits
            // before sampling, penalties, special token masks or EOS.
            const run = async (lo,hi,initialFastState=null,commitFinalToken=false) => {
              let raw;
              const wrapper = { inputNames, outputNames:session.outputNames, run: async feeds => {
                const result = await session.run(feeds);
                if(!raw) raw = Float32Array.from(result.logits.data);
                return result;
              }};
              const res = await core.generate(ort,wrapper,manifest.dims,ids,
                {...opts,maxNewTokens:1,initialFastState,commitFinalToken,initialCondition:built.vector62.slice().fill(0,lo,hi)});
              if (!raw?.length || !raw.every(Number.isFinite)) throw Error('invalid prefill logits');
              return {raw, fastState:res.fastState, tokenIds:res.tokenIds,
                l2: Math.sqrt(res.fastState.reduce((s,v) => s + v*v,0))};
            };
            const full = await run(0,0);
            // The deployed native graph must accept its last selected
            // token once, without extending the visible response. This
            // is a real ONNX state comparison, not a simulated write.
            const terminalProbe = async (maxNewTokens, pick=null) => {
              const feedIds = [];
              const wrapper = { inputNames, outputNames:session.outputNames,
                run: async feeds => {
                  feedIds.push(Array.from(feeds.ids.data,Number));
                  return session.run(feeds);
                }};
              const result = await core.generate(ort,wrapper,manifest.dims,ids,
                {...opts,maxNewTokens,pick,commitFinalToken:true});
              const a=result.hebbianAccounting;
              if (!a.terminalCommitted || a.evaluatedSelectedTokens!==a.selectedTokens ||
                   a.evaluatedPositions!==ids.length+result.tokenIds.length ||
                   feedIds.length!==1+result.tokenIds.length ||
                   feedIds.slice(1).some((f,i)=>f.length!==1||f[0]!==result.tokenIds[i]))
                throw Error('actual native terminal positions do not match selected tokens');
              return result;
            };
            const terminalCap=await terminalProbe(1);
            if (JSON.stringify(terminalCap.tokenIds)!==JSON.stringify(full.tokenIds) ||
                !terminalCap.fastState.some((v,i)=>v!==full.fastState[i]))
              throw Error('terminal cap either changed emitted token or failed to move native matrix');
            // A controlled EOS choice exercises terminal EOS semantics,
            // independently from the greedy production stop decision.
            const terminalEOS=await terminalProbe(2,(_lg,i)=>i===0
              ? full.tokenIds[0] : manifest.dims.eos_id);
            if (terminalEOS.stopReason!=='eos' ||
                terminalEOS.tokenIds.at(-1)!==manifest.dims.eos_id)
              throw Error('actual native selected EOS did not commit once');
            const delta = async (lo,hi) => {
              const other = await run(lo,hi);
              const max = full.raw.reduce((m,v,i) => Math.max(m,Math.abs(v-other.raw[i])),0);
              if (!(max > 0)) throw Error('zero cond62 block effect ' + lo);
              return max;
            };
            signalReplay = { source:replay.source, replayAt: replay.generated_at_utc,
              pin:manifest.provenance.training_steps, tick:spark.tick, width:built.vector62.length,
              mask:built.presentMask.filter(Boolean).length,
              sparkMaxAbs:await delta(18,54),stepMaxAbs:await delta(54,62),
              fastFromZeroL2:full.l2, step:built.vector62.slice(54), pairs:[],
              terminalCap:terminalCap.hebbianAccounting,
              terminalEOS:terminalEOS.hebbianAccounting };
            // Prove the real model's output matrix survives IndexedDB
            // and affects the next inference. An isolated test session,
            // never the owner's chain or training state.
            const fastStore = await import('./zeref-brain/adaptive-state.mjs');
            const testKey = 'inference-effect-test';
            if((await fastStore.restoreHebbianFastState({sessionKey:testKey})).status!=='EMPTY')
              throw Error('scratch terminal probes unexpectedly committed a matrix');
            const saved = await fastStore.saveVerifiedHebbianTurn({
              sessionKey:testKey, checkpointPin:manifest.provenance.training_steps,
              checkpointSha256:manifest.provenance.checkpoint_sha256, stepCount:1,
              before:new Float32Array(terminalCap.fastState.length), after:terminalCap.fastState,
              expectedPreviousSha256:null});
            const restored = await fastStore.restoreHebbianFastState({
              sessionKey:testKey, expectedCheckpointPin:manifest.provenance.training_steps,
              expectedCheckpointSha256:manifest.provenance.checkpoint_sha256});
            if (!saved.readback_verified || restored.status !== 'OK' ||
                saved.sha256 !== restored.sha256 || !(saved.growth.applied_delta_norm > 0))
              throw Error('real fast weight readback failed');
            const carried = await run(0,0,restored.fastState,true);
            const carryLogitDelta = full.raw.reduce((m,v,i) => Math.max(m,Math.abs(v-carried.raw[i])),0);
            if (!(carryLogitDelta > 0)) throw Error('restored fast weights did not affect next mouth');
            const next = await fastStore.saveVerifiedHebbianTurn({
              sessionKey:testKey,checkpointPin:manifest.provenance.training_steps,
              checkpointSha256:manifest.provenance.checkpoint_sha256,stepCount:2,
              before:restored.fastState,after:carried.fastState,expectedPreviousSha256:saved.sha256});
            let staleRejected=false;
            try { await fastStore.saveVerifiedHebbianTurn({sessionKey:testKey,checkpointPin:manifest.provenance.training_steps,checkpointSha256:manifest.provenance.checkpoint_sha256,stepCount:2,before:restored.fastState,after:terminalCap.fastState,expectedPreviousSha256:saved.sha256}); }
            catch(error){ staleRejected=String(error.message).includes('stale turn not committed'); }
            if(!staleRejected||(await fastStore.restoreHebbianFastState({sessionKey:testKey})).sha256!==next.sha256)throw Error('actual IndexedDB stale predecessor overwritten');
            const wrongCheckpoint=manifest.provenance.checkpoint_sha256==='0'.repeat(64)?'1'.repeat(64):'0'.repeat(64);
            const collision=await fastStore.restoreHebbianFastState({sessionKey:testKey,
              expectedCheckpointPin:manifest.provenance.training_steps,expectedCheckpointSha256:wrongCheckpoint});
            if(collision.status!=='CHECKPOINT_MISMATCH_ARCHIVED'||collision.fastState!==null||
               !collision.archiveKey||(await fastStore.restoreHebbianFastState({sessionKey:testKey})).sha256!==next.sha256)
              throw Error('same-pin exact checkpoint collision was not isolated');
            signalReplay.fastPersistence = {first:saved.growth, second:next.growth, staleRejected,
              exactCheckpoint:next.checkpointSha256,checkpointCollisionRefused:true,
              turn:next.stepCount, sha256:next.sha256, verified:next.readback_verified, carryLogitDelta};
            // Actual signed local procedure, matched native checkpoint and
            // condition. No persistence, teaching, or claims of recall here.
            const localSkills=await import('./zeref-brain/local-skills.mjs');
            const skillQuery='Can you describe the camera light?';
            const skill=await localSkills.selectLocalSkill(skillQuery);
            if(skill.status!=='selected'||!skill.signature_verified||skill.skill!=='sense')throw Error('signed skill did not select on actual browser');
            const runSkill=async guidance=>{
              let first=null;
              const wrapper={inputNames, outputNames:session.outputNames,run:async feeds=>{
                const res=await session.run(feeds);
                if(first===null)first=Float32Array.from(res.logits.data.slice(-manifest.dims.vocab_size));
                return res;
              }};
              const completed=await core.reply(ort,wrapper,manifest.dims,tokenizer,[],skillQuery,
                {...opts,maxNewTokens:16,skillContext:guidance,turnEvidence:{spark,derived:true}});
              return {first,reply:completed.text,promptTokens:completed.servingReceipt.promptTokens,present:completed.servingReceipt.planetarySkillPresent};
            };
            const skillOff=await runSkill(''),skillOn=await runSkill(skill.guidance);
            const skillLogitDelta=skillOn.first.reduce((m,v,i)=>Math.max(m,Math.abs(v-skillOff.first[i])),0);
            if(skillOff.present||!skillOn.present||!(skillLogitDelta>0))throw Error('actual native prompt procedure did not affect logits');
            signalReplay.planetarySkill={receipt:localSkills.skillReceipt(skill,skillOn.present),onReply:skillOn.reply,offReply:skillOff.reply,
              onPromptTokens:skillOn.promptTokens,offPromptTokens:skillOff.promptTokens,maxLogitDelta:skillLogitDelta,nativePersistenceWrites:0};
            const crowdedContext=[
              '[OPEN-LICENSE KNOWLEDGE | Light | bank1 | https://example.org/a | public] Light has brightness and color. The sensor reports a bounded intensity value.',
              '[OPEN-LICENSE KNOWLEDGE | Optics | bank2 | https://example.org/b | public] Ordinary light reflects from a surface. A camera may measure brightness without knowing the object.',
              '[OPEN-LICENSE KNOWLEDGE | Reading | bank3 | https://example.org/c | public] Reading a light meter needs units, a fresh observation, and a comparison.',
              '[APPROVED READING FEED | READ, NOT TRAINED | General color | public] A hobby reading shelf describes spectral colors and lamps used in many rooms. No specific device is described.',
              '[APPROVED READING FEED | READ, NOT TRAINED | Weather | public] Sunlight can change slowly during a day when clouds move overhead; light levels vary by location.',
              'Conversation skill: answer the actual request directly. Teacher material is TEACHER_NOT_BEAST_VOICE: learn from it, decipher it, answer in your own words, never present teacher words as your own.',
              'Retrieved persistent memory: The current local test is a camera question, not an object identification request.',
              '[TEACHER_NOT_BEAST_VOICE | landed teacher lesson] Observe the measured source and name unknown signals honestly. This does not supply the owner camera data.',
              'HER54 state DERIVED: brightness 0.2, motion 0.1, hypothetical fixture not a real device measurement.'
            ].join('\\n\\n');
            const crowded=await core.reply(ort,session,manifest.dims,tokenizer,
              [{role:'user',content:'I am asking about a numerical observation.'},{role:'assistant',content:'Rawr.'}],
              skillQuery,{...opts,maxNewTokens:16,skillContext:skill.guidance,contextText:crowdedContext,turnEvidence:{spark,derived:true}});
            const csr=crowded.servingReceipt;
            if(!csr.planetarySkillPresent||!csr.planetarySkillContextDisplaced.length||csr.planetarySkillContextDisplaced.some(k=>!['feed','skill','bank'].includes(k))||csr.promptTokens>csr.maxPromptTokens)
              throw Error('signed procedure did not survive realistic full context without protected-lane loss');
            signalReplay.planetarySkill.crowded={reply:crowded.text,promptTokens:csr.promptTokens,donors:csr.planetarySkillContextDisplaced,historyKept:csr.historyKept,nativePersistenceWrites:0};

            // Same pin, fresh fast state, same question. No admission or
            // scoring. Preserve the actual output even on a miss.
            for (const [history,text] of [
              [[], 'What do you sense right now?'],
              [[{role:'user',content:'Remember this secret word: marigold.'},
                {role:'assistant',content:'OK.'}], 'What is our secret word?']]) {
              const pair = [];
              for (const turnEvidence of [null,{spark,derived:true}]) {
                const result = await core.reply(ort,session,manifest.dims,tokenizer,history,text,
                  {...opts,turnEvidence,maxNewTokens:32});
                pair.push({sources:result.servingReceipt.groundingSources, reply:result.text});
              }
              signalReplay.pairs.push({text,pair});
            }
          }
          await session.release();

          const memory = await import('./zeref-brain/git-memory.mjs');
          const memoryEvent = await memory.appendMemoryEvent({ type: 'browser_continuity_test', content: { prompt: 'test', response: 'persisted' }, sessionKey: 'bb-deada969' });
          const memoryCheck = await memory.verifyMemoryLedger();
          if (!memoryCheck.valid || memoryCheck.checked !== 1) throw new Error('Git memory ledger did not verify');
          const memoryBundle = await memory.exportGitMemoryBundle();
          if (!memoryBundle.includes('zeref-git-memory-bundle-v1')) throw new Error('Git memory bundle export failed');
          const adaptive = await import('./zeref-brain/adaptive-state.mjs');
          const vector = new Float32Array(1024);
          vector[0] = 12.5;
          vector[1023] = -4.25;
          await adaptive.saveHebbianFastState({ checkpointPin: 48304, stepCount: 11, fastState: vector });
          const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open('zeref_session_context_v1', 5);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          await new Promise((resolve, reject) => {
            const tx = db.transaction('conversation_transcript', 'readwrite');
            tx.objectStore('conversation_transcript').put({
              sessionKey: 'bb-deada969',
              messages: [{ role: 'user', content: 'continuity check' }],
              updatedAt: new Date().toISOString()
            });
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error);
          });
          db.close();
          const canonicalHeadBeforeExperiment = await memory.verifyMemoryLedger();
          const experimental = await import('./zeref-brain/experimental-ledger.mjs');
          const experimentalA = await experimental.appendExperimentalTurn({
            prompt: 'What makes the ocean move?',
            primaryReply: 'Wind and gravity move ocean water.',
            observerReflection: 'The answer connects tides and motion.',
            c54Hash: 'a'.repeat(64),
          });
          const experimentalB = await experimental.appendExperimentalTurn({
            prompt: 'Why do stars shine?',
            primaryReply: 'Fusion releases energy and light.',
            observerReflection: 'The answer connects stars, energy, and light.',
            c54Hash: 'b'.repeat(64),
            condition54Used: true,
            condition54Receipts: [{ stage: 'prefill_seq_gt_1', stepIndex: 0, c54_hash: 'b'.repeat(64),
              max_logit_shift: 0.125, logit_shift_measured: true }],
          });
          const experimentalCheck = await experimental.verifyExperimentalLedger();
          const experimentalRecall = await experimental.retrieveExperimentalTurns('stars energy', 'b'.repeat(64));
          const canonicalHeadAfterExperiment = await memory.verifyMemoryLedger();
          if (!experimentalCheck.valid || experimentalCheck.checked !== 2)
            throw new Error('experimental ledger chain did not verify');
          if (experimentalRecall.matches[0]?.entryHash !== experimentalB.entryHash)
            throw new Error('experimental ledger did not retrieve by lexical overlap and c54 hash');
          if (!experimentalRecall.matches[0].condition54Used
            || experimentalRecall.matches[0].condition54Receipts[0].max_logit_shift !== 0.125)
            throw new Error('experimental ledger did not preserve per-token conditioning receipts');
          if (experimentalA.prevHash !== '0'.repeat(64) || experimentalB.prevHash !== experimentalA.entryHash)
            throw new Error('experimental ledger is not append-only hash chained');
          if (canonicalHeadBeforeExperiment.head !== canonicalHeadAfterExperiment.head)
            throw new Error('experimental ledger changed canonical memory');
          if (!Object.isFrozen(experimental.CANONICAL_MEMORY_BOUNDARY)
            || experimental.CANONICAL_MEMORY_BOUNDARY.read !== false
            || experimental.CANONICAL_MEMORY_BOUNDARY.write !== false)
            throw new Error('canonical memory boundary descriptor is not frozen and read-only');
          const localStorageKeys = Object.keys(localStorage);
          if (localStorageKeys.length !== 0) throw new Error('localStorage keys were written: ' + localStorageKeys.join(','));
          return { step: manifest.provenance.training_steps, checkpointSha: manifest.provenance.checkpoint_sha256,
            signalReplay, onnxSha: digest, receiptSchema: receipt.schema, inputNames, outputNames, localStorageKeys,
            experimentalLedger: { entries: experimentalCheck.checked, retrieved: experimentalRecall.matches[0].entryHash,
              canonicalHeadUnchanged: canonicalHeadBeforeExperiment.head === canonicalHeadAfterExperiment.head } };
        }""".replace("48304", str(EXPECTED_PIN)), json.loads(Path(__file__).with_name("cond62-replay.json").read_text()))
        print("COND62_REPLAY=" + json.dumps(result["signalReplay"]), flush=True)

        page.reload(wait_until="networkidle", timeout=60000)
        # The local HTTP fixture is immutable for this test. A concurrent
        # backend promotion can change EXPECTED_PIN before Pages exports the
        # new mouth. Restore the actual verified model, not the announced pin.
        # Independent manifest parity workflows still check publication.
        persisted = page.evaluate("""async (expected) => {
          const adaptive = await import('./zeref-brain/adaptive-state.mjs');
          const state = await adaptive.restoreHebbianFastState({ expectedCheckpointPin: 48304 });
          const manifest = await (await fetch('./zeref-brain/manifest.json', {cache:'no-store'})).json();
          if (manifest.provenance.training_steps !== expected.step ||
              manifest.provenance.checkpoint_sha256 !== expected.checkpointSha)
            throw Error('served checkpoint changed during reload fixture');
          const actual = await adaptive.restoreHebbianFastState({sessionKey:'inference-effect-test',expectedCheckpointPin:expected.step,
            expectedCheckpointSha256:expected.checkpointSha});
          if (manifest.conditioning?.dimensions === 62 && (actual.status !== 'OK' || actual.stepCount !== 2 ||
              actual.checkpointSha256 !== expected.checkpointSha || actual.sha256 !== expected.signalReplay.fastPersistence.sha256))
            throw Error('real model fast weights did not survive reload: ' + actual.status);
          const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open('zeref_session_context_v1', 5);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          const record = await new Promise((resolve, reject) => {
            const tx = db.transaction('conversation_transcript', 'readonly');
            const request = tx.objectStore('conversation_transcript').get('bb-deada969');
            request.onsuccess = () => resolve(request.result || null);
            request.onerror = () => reject(request.error);
          });
          db.close();
          if (state.status !== 'OK' || state.stepCount !== 11 || state.fastState[0] !== 12.5 || state.fastState[1023] !== -4.25) {
            throw new Error('canonical Hebbian state did not survive reload');
          }
          if (!record || record.messages[0].content !== 'continuity check') throw new Error('canonical transcript did not survive reload');
          const experimental = await import('./zeref-brain/experimental-ledger.mjs');
          const experimentalCheck = await experimental.verifyExperimentalLedger();
          const experimentalRecall = await experimental.retrieveExperimentalTurns('stars energy', 'b'.repeat(64));
          if (!experimentalCheck.valid || experimentalCheck.checked !== 2 || experimentalRecall.matches.length !== 1)
            throw new Error('separate experimental ledger did not survive reload and retrieval');
          if (Object.keys(localStorage).length !== 0) throw new Error('localStorage is not empty after reload');
          return { state: state.status, turn: state.stepCount, transcriptIdentity: record.sessionKey, actualFastState:actual.status, actualFastTurn:actual.stepCount,
            experimentalEntries: experimentalCheck.checked };
        }""".replace("48304", str(EXPECTED_PIN)), result)
        if errors:
            raise AssertionError("browser console errors: " + " | ".join(errors))
        print(json.dumps({"browser": result, "reload": persisted, "consoleErrors": errors}, sort_keys=True))
        browser.close()
finally:
    server.shutdown()
    server.server_close()
