/* Onyxx voice and growing parity (Lane I, 2026-12-26).
 * Cory order: voice and everything in the live Zeref main page also in the
 * Onyxx layer, with the current full loop logic, growing and learning.
 * This module is additive and light: it loads no model, adds no heavy DOM,
 * and never autoplays. Voice out is the device voice, a borrowed mouth,
 * same label and 340 character cap as Talk in chat.js. Voice in is browser
 * dictation where the browser offers it, labelled Unavailable where not.
 * Senses toggles write the same opt-in receipt the main page reads
 * (onyxx-sensors.mjs, same storage key); the camera and mic streams run on
 * the main page, numbers only, nothing kept or sent from here.
 * Growing cards read the served browser manifest tick_synapse block:
 * intended versus applied delta norms, so a capped or absent update is
 * shown as capped or absent, never painted as learning it did not do. */
import { getOptIn, setSightOptIn, setSoundOptIn } from './onyxx-sensors.mjs';

export const VOICE_CAP = 340;
export function capSpoken(text) { return String(text || '').slice(0, VOICE_CAP); }
export function synapseLine(block) {
  if (!block || typeof block !== 'object') return null;
  const f = (n) => (Number.isFinite(n) ? n.toFixed(6) : 'unavailable');
  return {
    updates: Number.isInteger(block.updates) ? block.updates : null,
    sparkApplied: f(block.spark_columns_18_53_delta_norm_total),
    sparkIntended: f(block.spark_columns_18_53_intended_delta_norm_total),
    stepApplied: f(block.step_columns_54_61_delta_norm_total),
    stepIntended: f(block.step_columns_54_61_intended_delta_norm_total),
    lastZeroReason: typeof block.last_zero_reason === 'string' ? block.last_zero_reason : null,
    roundNetCap: Number.isFinite(block.round_net_cap) ? block.round_net_cap : null,
  };
}

function $(id) { return document.getElementById(id); }
function setText(id, text) { const n = $(id); if (n) n.textContent = text; }

function wireVoice() {
  const status = $('onyxx-voice-status');
  const box = $('onyxx-voice-text');
  const speakBtn = $('onyxx-voice-speak');
  const stopBtn = $('onyxx-voice-stop');
  const listenBtn = $('onyxx-voice-listen');
  if (!status || !box || !speakBtn) return;
  const hasSynth = 'speechSynthesis' in window;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  status.textContent = (hasSynth ? 'Voice out ready on tap. ' : 'Voice out Unavailable in this browser. ')
    + (SR ? 'Mic dictation ready on tap.' : 'Mic dictation Unavailable in this browser, type instead.')
    + ' Device voice is a borrowed mouth. Zeref writes her own words in Talk.';
  speakBtn.addEventListener('click', () => {
    if (!hasSynth) { status.textContent = 'Voice out Unavailable in this browser. Her written words are in Talk.'; return; }
    const text = capSpoken(box.value.trim());
    if (!text) { status.textContent = 'Nothing to speak yet. Type a line, or tap Listen and dictate one.'; return; }
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.98; u.pitch = 1.05;
      u.onstart = () => { status.textContent = 'Speaking, device voice (borrowed mouth).'; };
      u.onend = () => { status.textContent = 'Done speaking. Tap Listen to dictate, or open Talk to hear her reply in her own words.'; };
      speechSynthesis.speak(u);
    } catch (e) { status.textContent = 'Device speech could not start here. Her written reply is still in Talk.'; }
  });
  if (stopBtn) stopBtn.addEventListener('click', () => { if (hasSynth) speechSynthesis.cancel(); });
  let recognition = null;
  if (listenBtn) listenBtn.addEventListener('click', () => {
    if (!SR) { status.textContent = 'Mic dictation is Unavailable in this browser. Nothing is listening. Type in Talk instead.'; return; }
    if (recognition) { try { recognition.stop(); } catch (e) { /* already stopped */ } recognition = null; listenBtn.setAttribute('aria-pressed', 'false'); listenBtn.textContent = 'Listen'; return; }
    recognition = new SR();
    recognition.lang = 'en-US'; recognition.interimResults = false;
    recognition.onresult = (ev) => {
      const said = ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : '';
      if (said) { box.value = said; status.textContent = 'Heard you. Open Talk and paste or retype it there; Zeref answers in her own words, teacher behind glass.'; }
    };
    recognition.onerror = () => { status.textContent = 'Dictation stopped or was refused. Nothing was sent anywhere.'; };
    recognition.onend = () => { recognition = null; listenBtn.setAttribute('aria-pressed', 'false'); listenBtn.textContent = 'Listen'; };
    try { recognition.start(); listenBtn.setAttribute('aria-pressed', 'true'); listenBtn.textContent = 'Stop listening'; status.textContent = 'Listening on this device only. Tap Stop listening to end.'; }
    catch (e) { recognition = null; status.textContent = 'Dictation could not start here. Type in Talk instead.'; }
  });
}

function wireSenses() {
  const sight = $('onyxx-sight-toggle');
  const sound = $('onyxx-sound-toggle');
  if (!sight || !sound) return;
  const paint = () => {
    const o = getOptIn();
    sight.setAttribute('aria-pressed', String(o.sight === true));
    sight.textContent = 'Sight opt-in: ' + (o.sight ? 'on' : 'off');
    sound.setAttribute('aria-pressed', String(o.sound === true));
    sound.textContent = 'Sound opt-in: ' + (o.sound ? 'on' : 'off');
    setText('onyxx-senses-status', 'Opt-in receipt seq ' + o.seq + ', same receipt the main page reads. Streams run on the main Zeref tab, numbers only, labelled MEASURED only for fresh real device light and sound. Off sends nothing, never a zero placeholder.');
  };
  sight.addEventListener('click', () => { setSightOptIn(!getOptIn().sight); paint(); });
  sound.addEventListener('click', () => { setSoundOptIn(!getOptIn().sound); paint(); });
  paint();
}

async function paintGrowing() {
  try {
    const r = await fetch('zeref-brain/manifest.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('manifest ' + r.status);
    const m = await r.json();
    const prov = m.provenance || {};
    const cond = m.conditioning || {};
    const line = synapseLine(cond.tick_synapse);
    setText('grow-pin', Number.isInteger(prov.training_steps) ? prov.training_steps.toLocaleString() : 'unavailable');
    setText('grow-pin-detail', 'Served browser manifest pin step, release ' + (prov.release_tag || 'unavailable') + '. Pin changes only when a candidate beats the gate.');
    if (line) {
      setText('grow-spark-synapse', line.sparkApplied + ' applied / ' + line.sparkIntended + ' intended');
      setText('grow-step-synapse', line.stepApplied + ' applied / ' + line.stepIntended + ' intended');
      setText('grow-synapse-detail', 'Tick synapse updates ' + (line.updates == null ? 'unavailable' : line.updates)
        + ', round net cap ' + (line.roundNetCap == null ? 'unavailable' : line.roundNetCap)
        + (line.lastZeroReason ? ', last zero reason ' + line.lastZeroReason : '')
        + '. Applied below intended means the cap held, shown as held. Spark SIMULATED plus respark RECORDED-derived, step DERIVED plus RECORDED-derived. No live quantum link.');
    } else {
      setText('grow-spark-synapse', 'unavailable');
      setText('grow-step-synapse', 'unavailable');
      setText('grow-synapse-detail', 'No tick_synapse block in the served manifest. Nothing is guessed.');
    }
    const norms = cond.cond_in_column_norms || {};
    setText('grow-norms', 'spark ' + (Number.isFinite(norms.slots_18_53) ? norms.slots_18_53.toFixed(6) : 'unavailable')
      + ' / step ' + (Number.isFinite(norms.slots_54_61) ? norms.slots_54_61.toFixed(6) : 'unavailable'));
    setText('grow-norms-detail', 'cond_in column norms from the served manifest, cond width ' + (cond.cond_width || 'unavailable') + '. A norm is a weight receipt, not a learning claim by itself.');
  } catch (e) {
    setText('grow-synapse-detail', 'Served manifest could not be read. Nothing is guessed.');
  }
}

if (typeof document !== 'undefined') {
  wireVoice();
  wireSenses();
  paintGrowing();
}
