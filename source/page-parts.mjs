// Files the build packs into the one HTML page.
// Critical files run before the first frame. Deferred files stay in the same
// page and start later. Both lists are the distribution; neither is a network chunk.

export const CRITICAL_FILES = [
  'gpu.js',
  'island.js',
  'sky.js',
  'shaders.js',
  'underwater.js',
  'ocean.js',
  'shore.js',
  'wildlife-core.js',
  'fish.js',
  'astro-data.js',
  'astro.js',
  'env.js',
  'env-sim.js',
  'insects.js',
  'birds.js',
  'land-animals.js',
  'app.js',
];

export const DEFERRED_FILES = [
  { id: 'ww-deferred-score', files: ['score.js'] },
  { id: 'ww-deferred-deep-sea', files: ['deep-sea.js'] },
  { id: 'ww-deferred-bench', files: ['bench.js'] },
  { id: 'ww-deferred-stream', files: ['stream.js'] },
  { id: 'ww-deferred-places', files: ['places-data.js'] },
];
