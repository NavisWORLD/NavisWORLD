import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  modelFamily,
  resolveModelCodec,
  encodeModelInput,
  decodeModelOutput,
  translateTeacherForGuest,
} from '../docs/zeref-brain/model-translator.mjs';

const state = Array.from({ length: 54 }, (_, i) => i === 7 ? null : Math.sin(i / 9));
const cases = [
  ['onnx-community/Qwen3-0.6B-Instruct-ONNX', 'qwen', 'native-chat-template'],
  ['onnx-community/Phi-3.5-mini-instruct-onnx-web', 'phi', 'native-chat-template'],
  ['onnx-community/SmolLM2-135M-Instruct-ONNX-MHA', 'smollm', 'native-chat-template'],
  ['Xenova/TinyLlama-1.1B-Chat-v1.0', 'llama', 'native-chat-template'],
  ['Xenova/bloom-560m', 'bloom', 'causal-prefix'],
  ['Xenova/opt-125m', 'opt', 'causal-prefix'],
  ['Xenova/gpt2', 'gpt', 'causal-prefix'],
  ['Xenova/pythia-160m', 'pythia', 'causal-prefix'],
  ['Xenova/codegen-350M-mono', 'coder', 'causal-prefix'],
  ['Xenova/LaMini-GPT-124M', 'lamini', 'causal-prefix'],
  ['community/unknown-model', 'generic', 'causal-prefix'],
];

for (const [modelId, family, protocol] of cases) {
  assert.equal(modelFamily(modelId), family, modelId);
  const codec = resolveModelCodec({
    modelId,
    kind: protocol === 'native-chat-template' ? 'chat' : 'base',
    chatTemplate: protocol === 'native-chat-template',
  });
  assert.equal(codec.family, family);
  assert.equal(codec.protocol, protocol);
  const encoded = encodeModelInput({
    codec,
    modelName: family,
    state,
    contextLines: ['teacher memory: example answer'],
    userText: 'transfer this task',
  });
  assert.equal(encoded.packet.identity, 'bb-deada969');
  assert.equal(encoded.packet.state.length, 54);
  assert.equal(encoded.packet.state[7], null);
  assert.ok(encoded.packet.missingChannels.includes(7));
  assert.match(encoded.messages[0].content, /You are not Zeref/);
  assert.match(encoded.prompt, /HER54 packet/);
  assert.ok(encoded.stateFingerprint);
}

const sourceCodec = resolveModelCodec({ modelId: 'onnx-community/Qwen3-0.6B-Instruct-ONNX', kind: 'chat', chatTemplate: true });
const teacher = decodeModelOutput({ codec: sourceCodec, text: 'A transferable answer from the Qwen guest.' });
assert.equal(teacher.kind, 'TEACHER_OUTPUT');
assert.equal(teacher.trainingStatus, 'candidate_not_trained');
assert.equal(teacher.nonEmpty, true);

const target = translateTeacherForGuest(teacher, 'Xenova/pythia-160m');
assert.equal(target.schema, 'zeref-cross-model-transfer/v1');
assert.equal(target.sourceFamily, 'qwen');
assert.equal(target.targetFamily, 'pythia');
assert.equal(target.sourceModelId, sourceCodec.modelId);
assert.equal(target.targetModelId, 'Xenova/pythia-160m');
assert.match(target.instruction, /fallible teacher example/);
assert.equal(target.teacherReply, teacher.reply);

assert.throws(() => encodeModelInput({ codec: sourceCodec, state: Array(53).fill(0) }), /exactly 54/);
assert.throws(() => encodeModelInput({ codec: sourceCodec, state: Array(54).fill(1.2) }), /finite values/);
assert.throws(() => translateTeacherForGuest({ ...teacher, nonEmpty: false }, 'Xenova/gpt2'), /empty teacher output/);
assert.throws(() => translateTeacherForGuest(teacher, ''), /targetModelId/);


const [modelsSource, chatSource] = await Promise.all([
  readFile(new URL('../docs/onyxx-models.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../docs/chat.js', import.meta.url), 'utf8'),
]);
assert.match(modelsSource, /translateTeacherForGuest/);
assert.match(modelsSource, /Verified cross-model teacher transfers/);
assert.match(modelsSource, /verifyMemoryLedger\(events\)/);
assert.match(modelsSource, /encodeModelInput\(/);
assert.match(chatSource, /retrieveMemoryContext\(text, 6\)/);
assert.match(chatSource, /transferSchema/);
assert.match(chatSource, /candidate_not_trained/);
assert.match(modelsSource, /HuggingFaceTB\/SmolLM2-360M-Instruct/);
assert.match(chatSource, /history: recentHistory/);

const reverseCodec = resolveModelCodec({ modelId: 'Xenova/pythia-160m', kind: 'base', chatTemplate: false });
const reverseTeacher = decodeModelOutput({ codec: reverseCodec, text: 'A useful Pythia teacher observation.' });
const reverseTransfer = translateTeacherForGuest(reverseTeacher, 'onnx-community/Qwen3-0.6B-Instruct-ONNX');
assert.equal(reverseTransfer.sourceFamily, 'pythia');
assert.equal(reverseTransfer.targetFamily, 'qwen');

console.log('Per-model HER54 translation contract passed: 11 model families, 54D null preservation, model-specific protocols, teacher output decoding, and cross-family transfer.');

// Compact phone prompt: Math shape, no JSON packet, recent history kept,
// teacher labelled behind glass and never impersonating Zeref.
const compactCodec = resolveModelCodec({ modelId: 'HuggingFaceTB/SmolLM2-360M-Instruct', kind: 'chat', chatTemplate: true });
const compact = encodeModelInput({
  codec: compactCodec, modelName: 'SmolLM2 360M Instruct', state,
  contextLines: ['senses: light MEASURED summary', 'retrieval kept: greeting row'],
  history: [{ role: 'user', content: 'hello earlier' }, { role: 'assistant', content: 'I am here.' }],
  userText: 'hello zeref', compact: true,
});
assert.match(compact.messages[0].content, /TEACHER_NOT_BEAST_VOICE/);
assert.match(compact.messages[0].content, /one or two complete, kind sentences/);
assert.doesNotMatch(compact.messages[0].content, /HER54 packet: \{/);
assert.deepEqual(compact.messages.slice(1, 3).map((m) => m.content), ['hello earlier', 'I am here.']);
assert.equal(compact.messages.at(-1).content, 'hello zeref');
assert.ok(compact.messages[0].content.length < 1400);
