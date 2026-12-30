/* Onyxx sensors, copied for the pages site from The-beast-box- main:
 * apps/beastbox-cloud/lib/companion/onyxx-sensors.mjs
 * (same code; imports ./field-perception.mjs from this same folder). */
/** Onyxx sensors: the user's opted-in browser sight and sound for Zeref.
 *
 * Cory, 2026-12-03: the user can opt in to give Zeref sight and sound
 * from their own browser, so she learns from that too. This extends the
 * existing sensor canon, it does not replace it.
 *
 * What this module is:
 * - Two independent opt-in toggles, one for sight and one for sound,
 *   both DEFAULT OFF. An explicit user tap turns one on. The choice is
 *   recorded as an opt-in receipt the layer can read.
 * - Summaries computed ON DEVICE from the existing channels
 *   (lib/companion/field-perception.mjs): brightness, hue, motion,
 *   gazeX/gazeY for sight; loudness, pitchHz for sound. Only numbers
 *   leave this module. No image or audio is ever kept or sent.
 * - Labels: fresh real device data is MEASURED; engine sky state is
 *   DERIVED (the existing Option C dedicated bridge sight field in
 *   lib/cosmos/sight.mjs stays as it is; this module only labels the
 *   numbers it is handed).
 * - A feed that is off sends NOTHING, never a 0 placeholder.
 * - No random-number calls anywhere in sense code. No model, no recognizer.
 */
import {analyzeFrame, analyzeAudio} from './field-perception.mjs';

export const ONYXX_SCHEMA = 'beastbox-onyxx-sensors-v1';
export const OPTIN_KEY = 'beastbox.onyxx.v1';
export const SIGHT_KEYS = ['brightness', 'hue', 'motion', 'gazeX', 'gazeY'];
export const SOUND_KEYS = ['loudness', 'pitchHz'];
export const WORLD_KEYS = ['brightness', 'sun_elev', 'day_weight'];

const r2 = (n) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

function defaultStore() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  } catch { /* no storage: defaults stay off */ }
  return null;
}

function readStored(store) {
  const s = store || defaultStore();
  if (!s) return {sight: false, sound: false, seq: 0};
  try {
    const raw = s.getItem(OPTIN_KEY);
    if (!raw) return {sight: false, sound: false, seq: 0};
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object') return {sight: false, sound: false, seq: 0};
    return {
      sight: o.sight === true,
      sound: o.sound === true,
      seq: Number.isInteger(o.seq) && o.seq >= 0 ? o.seq : 0,
    };
  } catch { return {sight: false, sound: false, seq: 0}; }
}

/** The current opt-in choice. Both toggles default off. */
export function getOptIn(store) {
  const o = readStored(store);
  return {sight: o.sight, sound: o.sound};
}

/** The opt-in receipt the layer can read: the choice plus its sequence. */
export function optInReceipt(store) {
  const o = readStored(store);
  return {schema: ONYXX_SCHEMA, sight: o.sight, sound: o.sound, seq: o.seq};
}

function setOne(channel, on, store) {
  const o = readStored(store);
  o[channel] = on === true;
  o.seq += 1;
  const s = store || defaultStore();
  if (s) {
    try { s.setItem(OPTIN_KEY, JSON.stringify(o)); } catch { /* receipt stays in memory */ }
  }
  return {schema: ONYXX_SCHEMA, sight: o.sight, sound: o.sound, seq: o.seq};
}

/** Explicit user tap to turn browser sight on or off. */
export function setSightOptIn(on, store) { return setOne('sight', on, store); }
/** Explicit user tap to turn browser sound on or off. */
export function setSoundOptIn(on, store) { return setOne('sound', on, store); }

/** Sight summary from one analyzeFrame result, or null when sight is off. Numbers only. */
export function summarizeSight(frameAnalysis, optIn) {
  if (!optIn || optIn.sight !== true) return null;
  if (!frameAnalysis || typeof frameAnalysis !== 'object') return null;
  const out = {label: 'MEASURED'};
  for (const k of SIGHT_KEYS) out[k] = r2(frameAnalysis[k]);
  return out;
}

/** Sound summary from one analyzeAudio result, or null when sound is off. Numbers only. */
export function summarizeSound(audioAnalysis, optIn) {
  if (!optIn || optIn.sound !== true) return null;
  if (!audioAnalysis || typeof audioAnalysis !== 'object') return null;
  const out = {label: 'MEASURED'};
  for (const k of SOUND_KEYS) out[k] = r2(audioAnalysis[k]);
  return out;
}

/** Engine sky state, labelled DERIVED. Takes a worldLight object (from
 * lib/cosmos/sight.mjs worldLightFrom) and keeps its numeric fields
 * only; every string (band, trend, feeling, event, hue family) is
 * dropped, so the result is numbers plus the label. Null when absent. */
export function labelDerivedWorldLight(worldLight) {
  if (!worldLight || typeof worldLight !== 'object') return null;
  const out = {label: 'DERIVED'};
  for (const k of WORLD_KEYS) {
    if (!Number.isFinite(worldLight[k])) return null;
    out[k] = r2(worldLight[k]);
  }
  return out;
}

/** Split one field-perception experience record into the onyxx sight and
 * sound summaries. Off channels are null, never zeros. */
export function summarizePerception(p, optIn) {
  return {
    sight: summarizeSight(p, optIn),
    sound: summarizeSound(p, optIn),
  };
}

/** One full onyxx summary, ready to send. The caller passes raw
 * analyzer results; this module applies the opt-in and the labels.
 * The result carries numbers and labels only, never media. */
export function buildOnyxxSummary({sightAnalysis = null, soundAnalysis = null, worldLight = null, optIn = null} = {}) {
  const o = optIn || {sight: false, sound: false};
  return {
    schema: ONYXX_SCHEMA,
    sight: summarizeSight(sightAnalysis, o),
    sound: summarizeSound(soundAnalysis, o),
    world: labelDerivedWorldLight(worldLight),
    optin: {sight: o.sight === true, sound: o.sound === true},
  };
}

/** Strict check: a summary is numbers and labels only. Anything else
 * (a string payload, an image, audio, an unknown key) fails. */
export function isNumericOnyxxSummary(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
  if (o.schema !== undefined && o.schema !== ONYXX_SCHEMA) return false;
  const keys = Object.keys(o);
  if (keys.some((k) => !['schema', 'sight', 'sound', 'world', 'optin'].includes(k))) return false;
  const channelOk = (block, allowed, label) => {
    if (block === null || block === undefined) return true;
    if (typeof block !== 'object' || Array.isArray(block)) return false;
    if (block.label !== label) return false;
    return Object.keys(block).every((k) => {
      if (k === 'label') return true;
      if (!allowed.includes(k)) return false;
      const v = block[k];
      return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e13;
    });
  };
  if (!channelOk(o.sight, SIGHT_KEYS, 'MEASURED')) return false;
  if (!channelOk(o.sound, SOUND_KEYS, 'MEASURED')) return false;
  if (!channelOk(o.world, WORLD_KEYS, 'DERIVED')) return false;
  if (o.optin !== null && o.optin !== undefined) {
    if (typeof o.optin !== 'object' || Array.isArray(o.optin)) return false;
    if (typeof o.optin.sight !== 'boolean' || typeof o.optin.sound !== 'boolean') return false;
  }
  return true;
}

/** Re-exported so the app shell has one import for the whole onyxx path. */
export {analyzeFrame, analyzeAudio};
