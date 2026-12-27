// WebGPU's descriptors are long and mostly alike. These say only what differs, and every
// part of the island that talks to the GPU says it through them.

// What a binding is, by one letter: u uniform, r storage read, w storage written,
// t texture read texel by texel, f filtered texture, d depth texture, m a depth texture
// with several samples to the pixel, s sampler,
// c comparison sampler, o texture written by a compute pass, a filtered stack of textures,
// v filtered volume. A dash leaves that binding's number unused.
const BINDING = {
  u: { buffer: { type: 'uniform' } }, r: { buffer: { type: 'read-only-storage' } }, w: { buffer: { type: 'storage' } },
  t: { texture: { sampleType: 'unfilterable-float' } }, f: { texture: { sampleType: 'float' } }, d: { texture: { sampleType: 'depth' } },
  m: { texture: { sampleType: 'depth', multisampled: true } },
  s: { sampler: { type: 'filtering' } }, c: { sampler: { type: 'comparison' } },
  o: { storageTexture: { access: 'write-only', format: 'rgba16float' } },
  a: { texture: { sampleType: 'float', viewDimension: '2d-array' } }, v: { texture: { sampleType: 'float', viewDimension: '3d' } }
};
// A bind group layout from a word, one letter a binding, numbered from `first`.
function layoutOf(device, stages, word, first) {
  const entries = [];
  const base = first || 0;
  for (let i = 0; i < word.length; i++) {
    const spec = BINDING[word[i]];
    if (!spec) continue;
    const entry = { binding: base + i, visibility: stages };
    if (spec.buffer) entry.buffer = spec.buffer;
    if (spec.texture) entry.texture = spec.texture;
    if (spec.sampler) entry.sampler = spec.sampler;
    if (spec.storageTexture) entry.storageTexture = spec.storageTexture;
    entries.push(entry);
  }
  return device.createBindGroupLayout({ entries: entries });
}
// A bind group from its resources in binding order. A buffer is wrapped on the way, and a
// null stands where the layout has a dash.
function groupOf(device, layout, list, first) {
  const entries = [];
  const base = first || 0;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (!r) continue;
    entries.push({ binding: base + i, resource: r instanceof GPUBuffer ? { buffer: r } : r });
  }
  return device.createBindGroup({ layout: layout, entries: entries });
}
// A texture to draw into. It can be read afterwards unless `usage` says otherwise, and
// holds `samples` samples to the pixel when that is given.
function targetOf(device, w, h, format, usage, samples) {
  return device.createTexture({ size: [w, h], format: format, sampleCount: samples || 1, usage: GPUTextureUsage.RENDER_ATTACHMENT | (usage == null ? GPUTextureUsage.TEXTURE_BINDING : usage) });
}
// A render pass: a colour view cleared to `clear` (kept when there is none), a depth view
// cleared to far. Either may be left out, or null to be filled in later.
function passOf(color, clear, depth) {
  return {
    colorAttachments: color === undefined ? [] : [{ view: color, loadOp: clear ? 'clear' : 'load', storeOp: 'store', clearValue: clear }],
    depthStencilAttachment: depth === undefined ? undefined : { view: depth, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' }
  };
}
