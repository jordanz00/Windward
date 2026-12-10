// Shoreline spray visibility. The shader in source/shaders.js uses these
// same edges. This is the render fade, not the wave simulation.
// A kind stays up close and falls off with distance. Mist goes first,
// then droplets, then the foam sheet. Nothing steps.

export function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Instance budgets. Each world cell holds three kinds. A higher preset
// adds another full pass over the same 28x28 window, it does not open
// a second simulation.
export const SPRAY_COUNT = { low: 2352, med: 4704, high: 7056 };
export const SPRAY_WINDOW = 28;
export const SPRAY_KINDS = 3;

// Collapse needed before that kind is visible. Foam on a steepening
// crest, droplets as it drops, mist only in the collapse.
export const KIND_NEED = { foam: 0.06, drop: 0.16, mist: 0.28 };
const KIND_WIDTH = 0.22;

export function sprayLod(dist) {
  return {
    foam: smoothstep(95, 18, dist),
    drop: smoothstep(72, 12, dist),
    mist: smoothstep(32, 6, dist),
    grow: smoothstep(10, 60, dist),
  };
}

export function edgeFade(cellsFromBorder) {
  return smoothstep(0, 2.2, cellsFromBorder);
}

export function kindForce(collapse, kind) {
  const need = KIND_NEED[kind];
  return smoothstep(need, need + KIND_WIDTH, collapse);
}
