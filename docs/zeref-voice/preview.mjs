// Original Cory Davis / NavisWORLD nonverbal voice renderer, derived from the
// public Zeref genome snapshot. No source recordings, voice cloning, or teacher words.
// No claim of intelligible speech or a Suno backend. Apache-2.0 source.
import { Voice } from './creature-voice.mjs';
export const VOICE_RECEIPT=Object.freeze({
  schema:'zeref-cst-voice-preview/v1',
  label:'SYNTHETIC, RECORDED-derived genome; nonverbal, not speech',
  sourceRevision:'4f277da3f86453d49ae914d8662308089c1f8ff5',
  sourceVoiceBlob:'ff439b7b4d6de1f3b9949a413dde2aaa0cfe6b95',
  sourceSnapshotBlob:'96ed43a335d9d61750e5b6eb9666bdd05096c6ab',
  sourcePath:'apps/beastbox-cloud/public/spark/zeref-live-20261010/unsigned-session.json',
  currentSensorsUsed:false,
  rawRecordingUsed:false
});
const genome=Object.freeze({
  "style": "growl",
  "base_pitch_hz": 325.5,
  "formants_hz": [
    583,
    1679
  ],
  "formant_q": 6.22,
  "wave": "sawtooth",
  "brightness": 0.586,
  "breath": 0.213,
  "speed_sps": 4.09,
  "vibrato_hz": 5.11,
  "vibrato_cents": 42.7,
  "am_hz": 38.8,
  "contour": "rise",
  "jump_semitones": 6.62,
  "rhythm": [
    0,
    0,
    0,
    0,
    1
  ],
  "rhythm_source": "top_state bit + seed-hash padding (1-bit run)",
  "vowels": [
    "a",
    "o",
    "i",
    "e"
  ],
  "vowel_formants": [
    [
      800,
      1200
    ],
    [
      500,
      900
    ],
    [
      320,
      2500
    ],
    [
      500,
      1900
    ]
  ],
  "vowel_source": "top outcomes of the run",
  "consonants": [
    "gr",
    "r",
    "g",
    "hr"
  ],
  "phrase_syllables": [
    2,
    5
  ],
  "gain": 0.685,
  "prng_seed": 2961729999,
  "chattiness": 0.54
});
export function previewSpec(mode='neutral'){
  if(!['neutral','calm','spark'].includes(mode))throw Error('invalid preview mode');
  const profile={...genome,gain:Math.min(.28,genome.gain)};
  const u=Voice.utterance(profile,2,mode,0,{focus:0,calm:0,spark:0});
  if(!Number.isFinite(u.dur)||u.dur<=0||u.dur>4)throw Error('voice duration');
  return {profile,utterance:u,receipt:VOICE_RECEIPT};
}
export function playPreview(context,mode='neutral'){
  const {profile,utterance}=previewSpec(mode);
  Voice.schedule(context,Voice.master(context),context.currentTime+.02,profile,utterance);
  return utterance.dur+.02;
}
export function renderPreview(mode='neutral'){
  const {profile,utterance}=previewSpec(mode);
  return Voice.renderWav([{t:.02,v:profile,u:utterance}],Math.ceil(utterance.dur+.2),22050);
}
