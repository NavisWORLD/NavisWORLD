import assert from 'node:assert/strict';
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

console.log('Per-model HER54 translation contract passed: 11 model families, 54D null preservation, model-specific protocols, teacher output decoding, and cross-family transfer.');
