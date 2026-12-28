// Graph bytes and tokenizer are already verified by brain.mjs.
export function verifyLoop46(manifest, outputs) {
  const loop = manifest.loop46;
  const graph = Array.isArray(outputs) && outputs.includes('loop46_depth');
  if (loop == null && !graph) return null;
  const sha = manifest.provenance?.checkpoint_sha256;
  if (!graph || !loop || loop.schema !== 'zeref-loop46/v1'
      || loop.contract !== 'zeref-loop46-her54/v1' || loop.output !== 'loop46_depth'
      || !/^[0-9a-f]{64}$/.test(sha) || loop.checkpoint_sha256 !== sha
      || loop.after_layer !== 46 || loop.before !== 'hebbian_memory'
      || loop.label !== 'DERIVED' || loop.her54_written !== false
      || loop.hebbian_writes_per_token !== 1 || loop.k_max !== 4
      || loop.tau !== .99 || loop.executed_passes !== 4 || loop.probe_parity !== true
      || !Number.isInteger(loop.updates) || loop.updates < 0
      || !Number.isFinite(loop.coupled_bound) || loop.coupled_bound < 0 || loop.coupled_bound > .999999
      || !Number.isFinite(loop.output_norm) || loop.output_norm < 0
      || loop.identity_output !== (loop.output_norm === 0)
      || (loop.bootstrap && (!loop.identity_output || loop.updates !== 0))
      || typeof loop.bootstrap !== 'boolean' || !Number.isInteger(manifest.dims?.n_layers)
      || manifest.dims.n_layers < 46 || manifest.dims?.cond_width !== 62
      || manifest.dims?.state_width !== 54 || manifest.dims?.hebbian_dim !== 32) {
    throw new Error('Unverified layer 46 loop or checkpoint mismatch');
  }
  return loop;
}
