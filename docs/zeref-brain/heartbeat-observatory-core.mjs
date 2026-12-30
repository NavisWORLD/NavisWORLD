export function parseGitMemoryBundle(text) {
  const lines = String(text || '').split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) throw new Error('The selected file is empty.');
  let header;
  let events;
  try {
    header = JSON.parse(lines[0]);
    events = lines.slice(1).map((line) => JSON.parse(line));
  } catch {
    throw new Error('The selected file is not valid JSONL.');
  }
  if (!header || header.schema !== 'zeref-git-memory-bundle-v1'
    || header.identity !== 'bb-deada969' || header.eventCount !== events.length) {
    throw new Error('The Git memory bundle header or identity is invalid.');
  }
  return { header, events };
}

function mean(values) {
  const valid = values.filter((value) => typeof value === 'number' && Number.isFinite(value));
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null;
}

export function extractHeartbeatPoints(events) {
  return events.filter((event) => event && event.type === 'zeref_heartbeat')
    .map((event) => {
      let record;
      try { record = JSON.parse(event.content); } catch { return null; }
      const state = record && record.state;
      const values = state && Array.isArray(state.after) && state.after.length === 54 ? state.after : null;
      if (!values) return null;
      const core = mean(values.slice(0, 12));
      const expansion = mean(values.slice(12, 54));
      const valid = values.filter((value) => typeof value === 'number' && Number.isFinite(value));
      const rms = valid.length
        ? Math.sqrt(valid.reduce((sum, value) => sum + value * value, 0) / valid.length)
        : null;
      return {
        sequence: event.sequence,
        timestamp: record.timestamp || event.timestamp || null,
        kind: record.kind || 'unknown',
        tick: Number.isInteger(record.tick) ? record.tick : null,
        observed: Number.isInteger(state.observed) ? state.observed : valid.length,
        gain: typeof record.recurrence?.gain === 'number' ? record.recurrence.gain : null,
        model: record.model?.name || record.model?.id || 'unavailable',
        conditioning: record.model?.conditioning || 'unavailable',
        inputHash: record.input?.sha256 || null,
        outputHash: record.output?.sha256 || null,
        stateHash: state.sha256 || null,
        core,
        expansion,
        rms,
        recurrenceValueRecorded: Object.hasOwn(record.recurrence || {}, 'value')
          || Object.hasOwn(record.recurrence || {}, 'n')
          || Object.hasOwn(record.recurrence || {}, 'next'),
      };
    }).filter(Boolean).sort((a, b) => a.sequence - b.sequence);
}
