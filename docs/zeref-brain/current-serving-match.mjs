// Source: C130 native same-prompt fixture. Never compare a new pin to stale expectations.
export function currentServingMatch(fixture, manifest, g, serving) {
  if (!fixture || fixture.checkpoint !== manifest.provenance.checkpoint_sha256 ||
      fixture.graph_sha256 !== manifest.onnx.sha256) return null;
  const row = fixture.rows.find(r => r.text === g.text &&
    JSON.stringify(r.history) === JSON.stringify(g.history));
  if (!row) return false;
  const equal=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
  return equal(row.serving_ids,serving.promptIds) && equal(row.native_ids,serving.tokenIds);
}
