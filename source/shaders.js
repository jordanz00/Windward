function shaderCode(res, span, wgrid, samples, opts) {
  const texel = (span * 2) / (res - 1);
  // Neighbor-color mix copied sky/background onto tree and mesh edges (ghost fringe)
  // and softened every silhouette. Keep the one-sample path sharp.
  const edgeGain = 0.0;
  const deferred = !!(opts && opts.deferred);
  const aces = !!(opts && opts.aces);
  const c = { res: res, span: span, wgrid: wgrid, samples: samples, texel: texel, edgeGain: edgeGain, deferred: deferred, aces: aces };
  return shaderLibWgsl(c) + '\n' + shaderGeoWgsl(c) + '\n' + shaderAirWgsl(c) + '\n' + shaderWaterWgsl(c);
}
