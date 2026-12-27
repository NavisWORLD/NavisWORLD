import assert from 'node:assert';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../docs/onyxx-console.html', import.meta.url), 'utf8');
const voice = readFileSync(new URL('../docs/onyxx-voice.mjs', import.meta.url), 'utf8');
const main = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const chat = readFileSync(new URL('../docs/chat.js', import.meta.url), 'utf8');
// Voice parity: main has it, Onyxx now has the same paths and labels.
assert.match(chat, /speechSynthesis/); assert.match(chat, /webkitSpeechRecognition/);
assert.match(voice, /speechSynthesis/); assert.match(voice, /webkitSpeechRecognition/);
assert.match(voice, /borrowed mouth/); assert.match(voice, /Unavailable/);
assert.match(voice, /VOICE_CAP = 340/);
// No autoplay, no model load, light DOM contract.
assert.match(voice, /speakBtn\.addEventListener\('click'/);
assert.doesNotMatch(voice, /onnx|ort\.|loadModel/i);
// Senses opt-in shared receipt, defaults off in the shared module.
assert.match(voice, /onyxx-sensors\.mjs/); assert.match(voice, /setSightOptIn/);
// Growing receipts: intended versus applied from served manifest.
assert.match(voice, /tick_synapse/); assert.match(voice, /intended/);
assert.match(html, /id="grow-spark-synapse"/); assert.match(html, /id="grow-step-synapse"/);
assert.match(html, /COSMIC GUIDE/); assert.match(html, /Create your own continuant/);
assert.match(html, /onyxx-voice\.mjs/);
assert.doesNotMatch(html + voice, /—/);
console.log('onyxx voice and growing parity contract: PASS');
