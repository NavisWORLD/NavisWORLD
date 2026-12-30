// Device compute worker: bounded math pieces off the page thread.
// Tasks: hebbian bond step, novelty scoring, folded context digest.
// No network, no storage, no data leaves the device from here.
self.onmessage = (e) => {
  const { id, kind, payload } = e.data || {};
  try {
    let result;
    if (kind === 'hebbian') {
      const { matrix, pre, post, rate } = payload;
      const rows = matrix.map((row, i) => row.map((w, j) =>
        Math.max(-1, Math.min(1, w + (rate || 0.01) * (pre[j] || 0) * (post[i] || 0)))));
      let d = 0;
      rows.forEach((row, i) => row.forEach((w, j) => { const x = w - matrix[i][j]; d += x * x; }));
      result = { matrix: rows, deltaNorm: Math.sqrt(d) };
    } else if (kind === 'novelty') {
      result = { scores: payload.topics.map((t) => {
        const words = new Set(String(t).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
        let best = 0;
        for (const seen of payload.seen || []) {
          const other = new Set(String(seen).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
          let hit = 0; words.forEach((w) => { if (other.has(w)) hit += 1; });
          best = Math.max(best, hit / Math.max(words.size, other.size || 1));
        }
        return words.size ? Math.max(0, Math.min(1, 1 - best)) : 0;
      }) };
    } else if (kind === 'fold') {
      const list = payload.lines || [];
      let digest = list.map((x) => String(x).replace(/\s+/g, ' ').trim().slice(0, 120)).join('\n');
      let truncated = 0;
      if (digest.length > payload.capChars) { truncated = digest.length - payload.capChars; digest = digest.slice(0, payload.capChars); }
      result = { digest, folded: list.length, dropped: 0, truncatedChars: truncated };
    } else {
      throw new Error('unknown device compute task: ' + kind);
    }
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};
