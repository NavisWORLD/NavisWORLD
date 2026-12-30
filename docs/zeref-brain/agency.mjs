// A second, self-initiated contribution after Zeref answers the user.
// This is generated text from the same pinned model, not evidence of consciousness.
export function buildIndependentThoughtPrompt({ checkpointStep, adaptiveTurn, sensorStatus }) {
  if (!Number.isInteger(checkpointStep) || checkpointStep < 0) {
    throw new TypeError('checkpointStep must be a non-negative integer');
  }
  if (!Number.isInteger(adaptiveTurn) || adaptiveTurn < 0) {
    throw new TypeError('adaptiveTurn must be a non-negative integer');
  }
  const sensors = typeof sensorStatus === 'string' && sensorStatus.trim()
    ? sensorStatus.trim()
    : 'text-only session; no live device sensors supplied';
  return [
    'You have already answered the user. Now make one separate, concise contribution in your own conversational voice.',
    'Choose one useful observation, related question, curiosity, or next idea that you would like to explore.',
    'Do not repeat the answer. Keep it to one or two sentences.',
    'Use only the conversation and the operational facts below. Do not claim consciousness, private feelings, live senses, or actions you did not perform.',
    'If you have no useful addition, say: Nothing else to add yet.',
    'Your current operational facts:',
    'Pinned checkpoint step: ' + checkpointStep,
    'Persisted adaptive-state turn before this contribution: ' + adaptiveTurn,
    'Sensor availability: ' + sensors,
  ].join('\n');
}
