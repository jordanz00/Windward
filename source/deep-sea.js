// Deferred marine extras (reef colour twins + deep-sea sharks) — off critical gzip.
// Appended before FishLife when ensureDeepSea() runs.
(function (g) {
  'use strict';
  if (typeof g.__wwAppendFishSpecies === 'function') {
    g.__wwAppendFishSpecies([
      // Reef colour twins 12–15 (shapeOf reuses critical meshes).
      { name: 'powder-blue tang', len: [0.18, 0.24], sb: 0.78, top: [0.26, 0.5, 0.7], bot: [0.26, 0.52, 0.72], wid: [0.06, 0.4, 0.7], ped: 0.055,
        tail: [0.0, 0.26, 0.45], dorsal: [0.22, 0.78, 0.13, 1], anal: [0.44, 0.78, 0.13, 1], pect: [0.27, -0.05, 0.17, 0.55], eye: [0.085, 0.07, 0.026, 0.05],
        fin: [[0.15, 0.35, 0.55], [0.55, 0.55, 0.2]],
        role: 2, cruise: 0.24, burst: 1.0, turn: 3.0, sep: 0.35, clear: 0.18, top_: 0.45, shy: 1.5, wander: 0.22, idle: 0.35, coh: 0.85, ali: 0.25, wag: 0.75, scull: 1.1, prey: 0, graze: 0.35, shapeOf: 3 },
      { name: 'sergeant major', len: [0.08, 0.12], sb: 0.72, top: [0.15, 0.42, 0.8], bot: [0.15, 0.45, 0.85], wid: [0.06, 0.38, 0.7], ped: 0.036,
        tail: [0.6, 0.4, 0], dorsal: [0.24, 0.7, 0.085, 3], anal: [0.47, 0.7, 0.075, 0], pect: [0.27, -0.03, 0.17, 0.5], eye: [0.085, 0.035, 0.026, 0.1],
        fin: [[0.55, 0.48, 0.12], [0.12, 0.1, 0.08]],
        role: 0, cruise: 0.22, burst: 1.1, turn: 5.5, sep: 0.09, clear: 0.1, top_: 0.3, shy: 1.4, wander: 0.45, idle: 0.35, coh: 1.15, ali: 0.55, wag: 1.05, scull: 1, prey: 1, shapeOf: 0 },
      { name: 'flame angelfish', len: [0.1, 0.14], sb: 0.8, top: [0.27, 0.52, 1.15], bot: [0.25, 0.55, 1.2], wid: [0.05, 0.4, 0.8], ped: 0.045,
        tail: [0.05, 0.2, 0.25], dorsal: [0.3, 0.8, 0.07, 3], anal: [0.52, 0.8, 0.075, 3], pect: [0.3, -0.04, 0.16, 0.5], eye: [0.115, 0.04, 0.028, 0.05],
        fin: [[0.85, 0.35, 0.05], [0.9, 0.55, 0.12]],
        role: 2, cruise: 0.2, burst: 0.85, turn: 4.2, sep: 0.18, clear: 0.12, top_: 0.35, shy: 1.3, wander: 0.28, idle: 0.32, coh: 0.95, ali: 0.28, wag: 0.85, scull: 1, prey: 1, graze: 0.45, shapeOf: 2 },
      { name: 'cleaner wrasse', len: [0.06, 0.09], sb: 0.76, top: [0.1, 0.42, 0.9], bot: [0.095, 0.45, 0.95], wid: [0.055, 0.38, 0.8], ped: 0.022,
        tail: [0.74, 0.3, 0], dorsal: [0.3, 0.74, 0.036, 0], anal: [0.54, 0.74, 0.03, 0], pect: [0.25, -0.02, 0.15, 0.35], eye: [0.07, 0.03, 0.023, 0.05],
        fin: [[0.15, 0.55, 0.55], [0.08, 0.22, 0.28]],
        role: 2, cruise: 0.28, burst: 1.2, turn: 5, sep: 0.12, clear: 0.08, top_: 0.35, shy: 1.1, wander: 0.4, idle: 0.25, coh: 0.7, ali: 0.35, wag: 1.15, scull: 0.9, prey: 1, shapeOf: 7 },
      { name: 'bluntnose sixgill', len: [3.6, 4.8], sb: 0.82, top: [0.125, 0.36, 0.55], bot: [0.11, 0.4, 0.6], wid: [0.085, 0.34, 0.55], ped: 0.028,
        tail: [0.48, 0.4, 0.2], dorsal: [0.48, 0.78, 0.07, 0], anal: [0.58, 0.8, 0.045, 0], pect: [0.2, -0.04, 0.26, 0.42], eye: [0.075, 0.015, 0.016, -0.2],
        fin: [[0.16, 0.14, 0.12], [0.06, 0.05, 0.05]],
        role: 4, cruise: 0.55, burst: 1.6, turn: 0.7, sep: 4.2, clear: 1.1, top_: 7.2, shy: 8.0, wander: 0.05, idle: 0.88, coh: 0.25, ali: 0.15, wag: 0.85, scull: 0.1, prey: 0, coarse: 1 },
      { name: 'bigeye sixgill', len: [1.45, 1.8], sb: 0.82, top: [0.12, 0.36, 0.55], bot: [0.105, 0.4, 0.6], wid: [0.08, 0.34, 0.55], ped: 0.026,
        tail: [0.48, 0.38, 0.2], dorsal: [0.48, 0.78, 0.065, 0], anal: [0.58, 0.8, 0.04, 0], pect: [0.2, -0.04, 0.24, 0.4], eye: [0.08, 0.03, 0.024, 0.05],
        fin: [[0.14, 0.13, 0.12], [0.05, 0.05, 0.05]],
        role: 4, cruise: 0.5, burst: 1.5, turn: 0.95, sep: 2.2, clear: 0.8, top_: 6.5, shy: 6.0, wander: 0.07, idle: 0.85, coh: 0.3, ali: 0.2, wag: 0.9, scull: 0.12, prey: 0, coarse: 1, shapeOf: 16 },
      { name: 'greenland shark', len: [4.0, 5.4], sb: 0.84, top: [0.14, 0.4, 0.5], bot: [0.12, 0.42, 0.55], wid: [0.1, 0.38, 0.5], ped: 0.032,
        tail: [0.35, 0.36, 0.35], dorsal: [0.4, 0.7, 0.055, 3], anal: [0.55, 0.74, 0.035, 3], pect: [0.22, -0.03, 0.22, 0.5], eye: [0.07, 0.025, 0.014, -0.1],
        fin: [[0.22, 0.2, 0.16], [0.1, 0.09, 0.07]],
        role: 4, cruise: 0.32, burst: 0.9, turn: 0.55, sep: 5.0, clear: 1.3, top_: 8.0, shy: 9.0, wander: 0.03, idle: 0.92, coh: 0.15, ali: 0.1, wag: 0.65, scull: 0.08, prey: 0, coarse: 1, shapeOf: 16 },
      { name: 'cookiecutter shark', len: [0.4, 0.54], sb: 0.78, top: [0.1, 0.4, 0.7], bot: [0.095, 0.42, 0.75], wid: [0.07, 0.38, 0.7], ped: 0.028,
        tail: [0.55, 0.28, 0.15], dorsal: [0.35, 0.65, 0.04, 3], anal: [0.5, 0.7, 0.03, 3], pect: [0.24, -0.02, 0.14, 0.35], eye: [0.09, 0.02, 0.02, 0.0],
        fin: [[0.28, 0.22, 0.18], [0.12, 0.08, 0.06]],
        role: 5, cruise: 0.35, burst: 1.6, turn: 2.8, sep: 0.7, clear: 0.5, top_: 8.0, shy: 3.0, wander: 0.18, idle: 0.7, coh: 0.85, ali: 0.75, wag: 1.2, scull: 0.25, prey: 0, coarse: 1 },
      { name: 'portuguese dogfish', len: [0.9, 1.22], sb: 0.8, top: [0.11, 0.38, 0.6], bot: [0.1, 0.4, 0.65], wid: [0.075, 0.36, 0.6], ped: 0.025,
        tail: [0.7, 0.32, 0.1], dorsal: [0.3, 0.55, 0.09, 2], anal: [0.52, 0.72, 0.04, 2], pect: [0.23, -0.03, 0.2, 0.38], eye: [0.075, 0.035, 0.018, 0.05],
        fin: [[0.2, 0.18, 0.16], [0.08, 0.07, 0.06]],
        role: 4, cruise: 0.4, burst: 1.4, turn: 1.3, sep: 1.8, clear: 0.55, top_: 6.8, shy: 4.5, wander: 0.08, idle: 0.8, coh: 0.45, ali: 0.35, wag: 0.9, scull: 0.18, prey: 0, coarse: 1, shapeOf: 10 },
      // Tropical colour families 21–30. shapeOf reuses a critical mesh; fishSkin paints the body.
      { name: 'lagoon chromis', len: [0.07, 0.1], sb: 0.72, top: [0.15, 0.42, 0.8], bot: [0.15, 0.45, 0.85], wid: [0.06, 0.38, 0.7], ped: 0.036,
        tail: [0.6, 0.4, 0], dorsal: [0.24, 0.7, 0.085, 3], anal: [0.47, 0.7, 0.075, 0], pect: [0.27, -0.03, 0.17, 0.5], eye: [0.085, 0.035, 0.026, 0.1],
        fin: [[0.1, 0.4, 0.55], [0.05, 0.2, 0.3]],
        role: 0, cruise: 0.24, burst: 1.15, turn: 6.2, sep: 0.08, clear: 0.1, top_: 0.28, shy: 1.4, wander: 0.55, idle: 0.28, coh: 1.3, ali: 0.6, wag: 1.25, scull: 1.15, prey: 1, shapeOf: 0 },
      { name: 'lemon butterflyfish', len: [0.12, 0.16], sb: 0.8, top: [0.27, 0.52, 1.15], bot: [0.25, 0.55, 1.2], wid: [0.05, 0.4, 0.8], ped: 0.045,
        tail: [0.05, 0.2, 0.25], dorsal: [0.3, 0.8, 0.07, 3], anal: [0.52, 0.8, 0.075, 3], pect: [0.3, -0.04, 0.16, 0.5], eye: [0.115, 0.04, 0.028, 0.05],
        fin: [[0.9, 0.75, 0.1], [0.95, 0.8, 0.2]],
        role: 2, cruise: 0.22, burst: 0.95, turn: 4.2, sep: 0.18, clear: 0.12, top_: 0.32, shy: 1.35, wander: 0.3, idle: 0.28, coh: 1, ali: 0.3, wag: 1.05, scull: 1.1, prey: 1, graze: 0.5, shapeOf: 2 },
      { name: 'reef fusilier', len: [0.18, 0.24], sb: 0.76, top: [0.1, 0.42, 0.9], bot: [0.095, 0.45, 0.95], wid: [0.055, 0.38, 0.8], ped: 0.022,
        tail: [0.74, 0.3, 0], dorsal: [0.3, 0.74, 0.036, 0], anal: [0.54, 0.74, 0.03, 0], pect: [0.25, -0.02, 0.15, 0.35], eye: [0.07, 0.03, 0.023, 0.05],
        fin: [[0.85, 0.7, 0.1], [0.2, 0.35, 0.45]],
        role: 5, cruise: 0.5, burst: 1.9, turn: 3.4, sep: 0.15, clear: 0.35, top_: 0.45, shy: 2.1, wander: 0.22, idle: 0.85, coh: 1.05, ali: 0.95, wag: 1.15, scull: 0.25, prey: 1, shapeOf: 7 },
      { name: 'barred dascyllus', len: [0.08, 0.12], sb: 0.78, top: [0.16, 0.42, 0.65], bot: [0.16, 0.45, 0.7], wid: [0.075, 0.36, 0.6], ped: 0.05,
        tail: [0.0, 0.27, 0.5], dorsal: [0.22, 0.76, 0.08, 3], anal: [0.5, 0.76, 0.085, 0], pect: [0.28, -0.04, 0.2, 0.75], eye: [0.09, 0.04, 0.025, 0.1],
        fin: [[0.9, 0.9, 0.88], [0.08, 0.08, 0.08]],
        role: 1, cruise: 0.14, burst: 0.8, turn: 7.2, sep: 0.06, clear: 0.03, top_: 0.28, shy: 0.85, wander: 0.45, idle: 0.55, coh: 2.1, ali: 0.15, wag: 1.35, scull: 1.45, prey: 1, shapeOf: 1 },
      { name: 'ember parrotfish', len: [0.28, 0.4], sb: 0.8, top: [0.15, 0.34, 0.55], bot: [0.14, 0.4, 0.6], wid: [0.085, 0.36, 0.55], ped: 0.05,
        tail: [0.28, 0.3, 0.1], dorsal: [0.24, 0.76, 0.034, 3], anal: [0.54, 0.76, 0.03, 3], pect: [0.26, -0.01, 0.2, 0.6], eye: [0.1, 0.065, 0.02, 0.05],
        fin: [[0.85, 0.35, 0.12], [0.4, 0.55, 0.2]],
        role: 2, cruise: 0.3, burst: 1.4, turn: 2.5, sep: 0.48, clear: 0.16, top_: 0.48, shy: 1.8, wander: 0.22, idle: 0.28, coh: 0.85, ali: 0.28, wag: 0.6, scull: 1.7, prey: 0, graze: 0.7, shapeOf: 4 },
      { name: 'blue angelfish', len: [0.18, 0.24], sb: 0.78, top: [0.26, 0.5, 0.7], bot: [0.26, 0.52, 0.72], wid: [0.06, 0.4, 0.7], ped: 0.055,
        tail: [0.0, 0.26, 0.45], dorsal: [0.22, 0.78, 0.13, 1], anal: [0.44, 0.78, 0.13, 1], pect: [0.27, -0.05, 0.17, 0.55], eye: [0.085, 0.07, 0.026, 0.05],
        fin: [[0.1, 0.35, 0.7], [0.85, 0.7, 0.15]],
        role: 2, cruise: 0.22, burst: 0.95, turn: 3.1, sep: 0.32, clear: 0.16, top_: 0.4, shy: 1.5, wander: 0.24, idle: 0.32, coh: 0.8, ali: 0.22, wag: 0.9, scull: 1.2, prey: 0, graze: 0.4, shapeOf: 3 },
      { name: 'silver trevally', len: [0.36, 0.52], sb: 0.76, top: [0.165, 0.42, 0.7], bot: [0.14, 0.45, 0.8], wid: [0.06, 0.36, 0.7], ped: 0.017,
        tail: [0.86, 0.44, 0], dorsal: [0.34, 0.75, 0.11, 2], anal: [0.5, 0.75, 0.09, 2], pect: [0.25, -0.03, 0.27, 0.22], eye: [0.075, 0.05, 0.022, 0.05],
        fin: [[0.3, 0.34, 0.3], [0.42, 0.4, 0.18]],
        role: 5, cruise: 0.62, burst: 2.1, turn: 2.2, sep: 0.45, clear: 0.3, top_: 0.5, shy: 2.2, wander: 0.16, idle: 0.7, coh: 0.9, ali: 0.7, wag: 0.85, scull: 0.25, prey: 0, shapeOf: 6 },
      { name: 'queen angelfish', len: [0.2, 0.28], sb: 0.78, top: [0.26, 0.5, 0.7], bot: [0.26, 0.52, 0.72], wid: [0.06, 0.4, 0.7], ped: 0.055,
        tail: [0.0, 0.26, 0.45], dorsal: [0.22, 0.78, 0.13, 1], anal: [0.44, 0.78, 0.13, 1], pect: [0.27, -0.05, 0.17, 0.55], eye: [0.085, 0.07, 0.026, 0.05],
        fin: [[0.05, 0.09, 0.28], [0.25, 0.42, 0.62]],
        role: 2, cruise: 0.24, burst: 1.0, turn: 2.8, sep: 0.38, clear: 0.18, top_: 0.45, shy: 1.6, wander: 0.2, idle: 0.32, coh: 0.8, ali: 0.22, wag: 0.75, scull: 1.15, prey: 0, graze: 0.35, shapeOf: 3 },
      { name: 'azure chromis', len: [0.07, 0.1], sb: 0.72, top: [0.15, 0.42, 0.8], bot: [0.15, 0.45, 0.85], wid: [0.06, 0.38, 0.7], ped: 0.036,
        tail: [0.6, 0.4, 0], dorsal: [0.24, 0.7, 0.085, 3], anal: [0.47, 0.7, 0.075, 0], pect: [0.27, -0.03, 0.17, 0.5], eye: [0.085, 0.035, 0.026, 0.1],
        fin: [[0.1, 0.4, 0.55], [0.05, 0.2, 0.3]],
        role: 0, cruise: 0.26, burst: 1.15, turn: 6, sep: 0.075, clear: 0.1, top_: 0.28, shy: 1.25, wander: 0.55, idle: 0.25, coh: 1.35, ali: 0.7, wag: 1.3, scull: 1.05, prey: 1, shapeOf: 0 },
      { name: 'longnose butterflyfish', len: [0.12, 0.16], sb: 0.8, top: [0.27, 0.52, 1.15], bot: [0.25, 0.55, 1.2], wid: [0.05, 0.4, 0.8], ped: 0.045,
        tail: [0.05, 0.2, 0.25], dorsal: [0.3, 0.8, 0.07, 3], anal: [0.52, 0.8, 0.075, 3], pect: [0.3, -0.04, 0.16, 0.5], eye: [0.115, 0.04, 0.028, 0.05],
        fin: [[0.9, 0.75, 0.1], [0.95, 0.8, 0.2]],
        role: 2, cruise: 0.21, burst: 0.9, turn: 4.1, sep: 0.18, clear: 0.12, top_: 0.33, shy: 1.35, wander: 0.28, idle: 0.3, coh: 1, ali: 0.3, wag: 1, scull: 1, prey: 1, graze: 0.4, shapeOf: 2 }
    ]);
  }

  if (typeof g.__wwABS === 'function') {
    g.__wwABS([
      { id: 'tropicbird', role: 0, n: 16, len: 0.55, reach: 200, cruise: 10, burst: 15, flap: 3.6, glide: 0.68,
        sep: 5, coh: 0.35, ali: 0.7, alt: [45, 110], habitat: 'sea',
        body: [0.92, 0.93, 0.94], belly: [0.96, 0.96, 0.95], tip: [0.08, 0.08, 0.1], beak: [0.75, 0.35, 0.08],
        span: 1.15, fork: 0.7, neck: 0.1 },
      { id: 'heron', role: 3, n: 3, len: 0.85, reach: 75, cruise: 5.5, burst: 9, flap: 3.6, glide: 0.45,
        sep: 6, coh: 0.1, ali: 0.08, alt: [0.1, 0.4], habitat: 'shallow',
        body: [0.55, 0.58, 0.52], belly: [0.72, 0.74, 0.68], tip: [0.35, 0.36, 0.32], beak: [0.75, 0.55, 0.12],
        span: 1.2, fork: 0.05, neck: 0.65, legs: 1 },
      { id: 'kingfisher', role: 5, n: 6, len: 0.18, reach: 35, cruise: 8, burst: 14, flap: 12, glide: 0.08,
        sep: 2, coh: 0.15, ali: 0.1, alt: [2, 12], habitat: 'forest',
        body: [0.08, 0.42, 0.55], belly: [0.85, 0.55, 0.12], tip: [0.05, 0.28, 0.42], beak: [0.75, 0.45, 0.08],
        span: 0.38, fork: 0.08, neck: 0.04, hunt: 1 },
      { id: 'dove', role: 4, n: 8, len: 0.22, reach: 40, cruise: 6, burst: 10, flap: 7, glide: 0.2,
        sep: 1.2, coh: 0.45, ali: 0.25, alt: [3, 14], habitat: 'forest',
        body: [0.55, 0.52, 0.48], belly: [0.78, 0.76, 0.72], tip: [0.35, 0.32, 0.28], beak: [0.35, 0.28, 0.18],
        span: 0.42, fork: 0.05, neck: 0.06 },
      { id: 'noddy', role: 0, n: 26, len: 0.4, reach: 180, cruise: 9.5, burst: 14, flap: 4.2, glide: 0.5,
        sep: 3.2, coh: 0.7, ali: 0.8, alt: [12, 48], habitat: 'sea',
        body: [0.12, 0.1, 0.09], belly: [0.22, 0.18, 0.14], tip: [0.05, 0.05, 0.05], beak: [0.15, 0.12, 0.1],
        span: 0.85, fork: 0.2, neck: 0.06 },
      { id: 'whittern', role: 1, n: 30, len: 0.32, reach: 130, cruise: 11, burst: 17, flap: 8.2, glide: 0.28,
        sep: 2, coh: 0.95, ali: 1, alt: [5, 26], habitat: 'coast',
        body: [0.94, 0.95, 0.96], belly: [0.98, 0.98, 0.97], tip: [0.15, 0.15, 0.16], beak: [0.15, 0.15, 0.16],
        span: 0.78, fork: 0.35, neck: 0.06, cap: 1 },
      { id: 'lorikeet', role: 4, n: 12, len: 0.24, reach: 42, cruise: 7, burst: 12, flap: 9, glide: 0.1,
        sep: 1.1, coh: 0.4, ali: 0.25, alt: [4, 16], habitat: 'forest',
        body: [0.15, 0.55, 0.22], belly: [0.85, 0.25, 0.12], tip: [0.1, 0.25, 0.7], beak: [0.8, 0.25, 0.1],
        span: 0.48, fork: 0.12, neck: 0.04 },
      { id: 'plover', role: 2, n: 12, len: 0.22, reach: 50, cruise: 8, burst: 13, flap: 9.5, glide: 0.12,
        sep: 0.8, coh: 0.65, ali: 0.35, alt: [0.05, 0.25], habitat: 'beach',
        body: [0.55, 0.42, 0.16], belly: [0.9, 0.86, 0.7], tip: [0.2, 0.16, 0.08], beak: [0.15, 0.12, 0.08],
        span: 0.58, fork: 0.04, neck: 0.05, legs: 1 },
      { id: 'shearwater', role: 0, n: 24, len: 0.48, reach: 210, cruise: 12, burst: 16, flap: 3.1, glide: 0.84,
        sep: 3.2, coh: 0.85, ali: 0.95, alt: [3, 16], habitat: 'sea',
        body: [0.22, 0.2, 0.18], belly: [0.84, 0.82, 0.76], tip: [0.08, 0.08, 0.08], beak: [0.35, 0.28, 0.18],
        span: 1.05, fork: 0.12, neck: 0.05 },
      { id: 'booby', role: 1, n: 18, len: 0.78, reach: 170, cruise: 12, burst: 18, flap: 3.6, glide: 0.62,
        sep: 4, coh: 0.7, ali: 0.8, alt: [6, 32], habitat: 'coast',
        body: [0.93, 0.94, 0.9], belly: [0.97, 0.97, 0.95], tip: [0.1, 0.12, 0.16], beak: [0.75, 0.8, 0.2],
        span: 1.2, fork: 0.1, neck: 0.12 },
      { id: 'swift', role: 6, n: 28, len: 0.16, reach: 110, cruise: 14, burst: 20, flap: 12, glide: 0.38,
        sep: 1.1, coh: 1.15, ali: 1.1, alt: [16, 64], habitat: 'air',
        body: [0.14, 0.14, 0.16], belly: [0.32, 0.3, 0.28], tip: [0.06, 0.06, 0.08], beak: [0.08, 0.08, 0.08],
        span: 0.58, fork: 0.48, neck: 0.02, hunt: 1 }
    ]);
  }
  if (typeof g.__wwBM === 'function') g.__wwBM(function (BUGS) {
    BUGS[0].n = 14; BUGS[0].tints.push([0.55, 0.55, 0.58], [0.35, 0.08, 0.4], [0.15, 0.45, 0.22]);
    BUGS[1].n = 11; BUGS[1].tints.push([0.55, 0.08, 0.45], [0.1, 0.55, 0.35]);
    BUGS[2].n = 18; BUGS[2].tints.push([0.72, 0.08, 0.12, 0], [0.85, 0.55, 0.08, 0], [0.15, 0.35, 0.55, 1], [0.9, 0.75, 0.2, 2]);
    BUGS[3].n = 20; BUGS[4].n = 8; BUGS[4].tints.push([0.45, 0.28, 0.12, 3], [0.2, 0.22, 0.18, 3]);
    BUGS[7].n = 12; BUGS[7].tints.push([0.08, 0.22, 0.28], [0.45, 0.12, 0.08]);
  });
  if (typeof g.__wwAB === 'function') {
    g.__wwAB([
      { id: 'hoverfly', site: 'bloom', n: 12, len: 0.01, reach: 14, tints: [[0.85, 0.75, 0.15], [0.9, 0.55, 0.08]], mesh: 5 },
      { id: 'ladybug', site: 'bloom', n: 10, len: 0.008, reach: 10, tints: [[0.75, 0.08, 0.05], [0.55, 0.05, 0.04]], mesh: 7 },
      { id: 'glasswing', site: 'bloom', n: 8, len: 0.038, reach: 32, tints: [[0.75, 0.88, 0.7, 1], [0.65, 0.45, 0.85, 2]], mesh: 2 },
      { id: 'wasp', site: 'bloom', n: 8, len: 0.016, reach: 18, tints: [[0.12, 0.1, 0.08], [0.55, 0.32, 0.05]], mesh: 3 },
      { id: 'katydid', site: 'litter', n: 10, len: 0.028, reach: 12, tints: [[0.14, 0.42, 0.1], [0.22, 0.5, 0.12]], mesh: 7 },
      { id: 'jewel', site: 'shade', n: 8, len: 0.014, reach: 11, tints: [[0.05, 0.38, 0.28], [0.12, 0.18, 0.48], [0.48, 0.12, 0.32]], mesh: 7 }
    ]);
  }
  if (typeof g.BugLife === 'function') {
    g.BugLife.prototype.hoverfly = function (a, dt) {
      const rnd = this.rnd, S = this.sites.bloom, i = a.site;
      a.t -= dt; a.ph += dt * (140 + a.seed * 50); a.amp = 0.8; a.wing = 0.08; a.sweep = 0.18;
      if (a.st === 0) {
        const w = Math.sin(this.time * 4.2 + a.seed * 11) * 0.03;
        const d = this.fly(a, S[i] + S[i + 3] * 0.03 + w, S[i + 1] + 0.05 + Math.abs(w) * 0.4, S[i + 2] + S[i + 4] * 0.03, 2.8, 12, dt);
        const gust = this.blow(a, 0.05, dt);
        if (d < 0.06 || a.t < -6 || (gust > 10 && d < 0.4)) { a.st = 1; a.t = (gust > 10 ? 2 : 0.6) + rnd() * (gust > 10 ? 4 : 1.8); }
      } else {
        const w = Math.sin(this.time * 3.5 + a.seed * 7) * 0.02;
        this.fly(a, S[i] + w, S[i + 1] + 0.04, S[i + 2] - w * 0.5, 0.55, 9, dt);
        a.pitch = 0.15; a.roll = Math.sin(this.time * 5 + a.seed) * 0.15;
        if ((a.t < 0 || a.scare) && !a.scare && envWindAt(a.x, a.z) > 10) a.t = 1.5 + rnd() * 2;
        if (a.t < 0 || a.scare) { this.bloom(a, rnd() < 0.7 ? 1.5 : 12); a.st = 0; a.t = 0; }
      }
    };
    g.BugLife.prototype.glasswing = function (a, dt) {
      g.BugLife.prototype.butterfly.call(this, a, dt);
      if (a.st === 0) {
        a.roll = Math.max(-0.7, Math.min(0.7, a.roll + Math.sin(this.time * 2.4 + a.seed * 8) * 0.18));
        a.amp = Math.min(1, a.amp + 0.1);
      }
    };
    g.BugLife.prototype.wasp = function (a, dt, B) {
      g.BugLife.prototype.bee.call(this, a, dt, B);
      a.ph += dt * 55;
      a.amp = Math.min(1, a.amp + 0.12);
    };
    g.BugLife.prototype.katydid = function (a, dt) {
      g.BugLife.prototype.beetle.call(this, a, dt);
      if (a.hop == null) a.hop = 0;
      if (a.st === 0 && a.hop <= 0 && this.rnd() < dt * 0.8) a.hop = 0.18;
      if (a.hop > 0) { a.y += Math.sin((a.hop / 0.18) * 3.1416) * 0.08; a.hop -= dt * 0.55; }
    };
    g.BugLife.prototype.jewel = g.BugLife.prototype.beetle;
    g.BugLife.prototype.ladybug = function (a, dt) {
      const rnd = this.rnd, S = this.sites.bloom, i = a.site;
      a.t -= dt;
      if (a.st === 0) {
        a.amp = 0.55; a.ph += dt * 90; a.wing = 0.15; a.sweep = 0.3;
        const gust = envWindAt(a.x, a.z);
        const d = this.fly(a, S[i], S[i + 1] + 0.01, S[i + 2], 1.4, 8, dt);
        if (d < 0.03 || a.t < -5 || (gust > 10 && d < 0.45)) {
          a.st = 1; a.t = (gust > 10 ? 4 : 2) + rnd() * 6; a.x = S[i]; a.y = S[i + 1] + 0.006; a.z = S[i + 2];
          a.vx = a.vy = a.vz = 0; a.amp = 0; a.sweep = 1.1;
        }
      } else {
        a.amp = 0; a.sweep = 1.15; a.wing = 0.1; a.pitch = 0.2; a.roll = 0;
        a.yaw += Math.sin(this.time * 0.8 + a.seed * 20) * 0.4 * dt; a.gait += dt * 2.5;
        if ((a.t < 0 || a.scare) && !a.scare && envWindAt(a.x, a.z) > 10) a.t = 2 + rnd() * 3;
        if (a.t < 0 || a.scare) { this.bloom(a, rnd() < 0.6 ? 1.2 : 10); a.st = 0; a.t = 0; }
      }
    };
  }

  g.__wwSRT = function (ctx) {
    const school = ctx.school, tour = ctx.tour, heads = ctx.heads, rnd = ctx.rnd, f = ctx.f;
    let twin = 0;
    for (let hi = 0; hi < heads.length; hi++) {
      const h = heads[hi];
      twin++;
      if (h.branchy && twin % 3 === 0 && rnd() < 0.55 * f) school(13, (10 + rnd() * 14) * Math.min(f, 1.2), [h.x, Math.min(h.top + 0.4, -0.5), h.z], 0.55 + h.r * 0.35, null, 0);
      if (twin % 5 === 1 && rnd() < f) school(12, 1 + ((rnd() * 2) | 0), [h.x, Math.min(h.top + 0.35, -0.55), h.z], 0.65, tour(h, 28, 4, 1.0, 0.35), 8);
      if (twin % 4 === 2 && rnd() < f) school(14, 2, [h.x, Math.min(h.top + 0.28, -0.5), h.z], 0.4, tour(h, 22, 4, 0.9, 0.25), 7);
      if (h.anemone && rnd() < 0.45 * f) school(15, 1 + ((rnd() * 2) | 0), [h.anemone[0], h.anemone[1] + 0.12, h.anemone[2]], 0.55, tour(h, 18, 3, 0.85, 0.2), 5);
      // More reef fish. Shared meshes; fishSkin maps 21–30 onto painted bodies (sharks 16–20 stay put).
      if (h.branchy && twin % 3 === 0 && rnd() < 0.62 * f) school(21, (8 + rnd() * 10) * Math.min(f, 1.15), [h.x, Math.min(h.top + 0.32, -0.48), h.z], 0.55, null, 0);
      if (h.anemone && rnd() < 0.55 * f) school(24, 2 + ((rnd() * 2) | 0), [h.anemone[0], h.anemone[1] + 0.08, h.anemone[2]], 0.28, null, 0);
      if (twin % 5 === 1 && rnd() < 0.5 * f) school(22, 2, [h.x, Math.min(h.top + 0.22, -0.5), h.z], 0.4, tour(h, 24, 4, 0.9, 0.28), 8);
      if (twin % 6 === 3 && rnd() < 0.4 * f) school(25, 2, [h.x, Math.min(h.top + 0.2, -0.55), h.z], 0.7, tour(h, 26, 4, 1.0, 0.25), 10);
      if (twin % 7 === 4 && rnd() < 0.4 * f) school(26, 1 + ((rnd() * 2) | 0), [h.x, Math.min(h.top + 0.26, -0.5), h.z], 0.5, tour(h, 22, 4, 0.9, 0.25), 8);
      if (twin % 5 === 2 && rnd() < 0.35 * f) school(27, 3 + ((rnd() * 3) | 0), [h.x + 2, Math.min(h.top + 0.15, -0.7), h.z], 1.4, tour(h, 36, 4, 1.2, 0.4), 0);
      if (twin % 6 === 0 && rnd() < 0.35 * f) school(28, 1 + ((rnd() * 2) | 0), [h.x, Math.min(h.top + 0.24, -0.5), h.z], 0.55, tour(h, 24, 3, 0.9, 0.25), 8);
      if (h.branchy && twin % 8 === 5 && rnd() < 0.4 * f) school(29, (6 + rnd() * 8) * Math.min(f, 1.1), [h.x + 1.2, Math.min(h.top + 0.4, -0.48), h.z], 0.45, null, 0);
      if (twin % 4 === 3 && rnd() < 0.3 * f) school(30, 2, [h.x, Math.min(h.top + 0.22, -0.5), h.z], 0.4, tour(h, 22, 3, 0.9, 0.25), 7);
    }
    // A couple of fusilier rivers along the outer heads, not one school per head.
    if (heads.length > 4) {
      const h = heads[(rnd() * heads.length) | 0];
      school(23, (24 + rnd() * 28) * Math.min(f, 1.25), [h.x + 8, Math.min(h.top + 0.15, -0.7), h.z], 2.2, tour(h, 42, 5, 1.3, 0.45), 0);
      const h2 = heads[(rnd() * heads.length) | 0];
      if (h2 && h2 !== h) school(23, (18 + rnd() * 20) * Math.min(f, 1.2), [h2.x - 6, Math.min(h2.top + 0.2, -0.65), h2.z], 1.8, tour(h2, 36, 4, 1.2, 0.4), 0);
    }
  };

  g.__wwSeedDeepSharks = function (ctx) {
    const S = ctx.S, school = ctx.school, bedAt = ctx.bedAt, open = ctx.open, rnd = ctx.rnd, f = ctx.f, reef = ctx.reef;
    // Y stays in deep water: at least `need` metres down, and a couple of metres off the bed.
    const deepLane = function (anchors, need) {
      const pts = [];
      for (let i = 0; i < anchors.length; i++) {
        const a = anchors[i], b = bedAt(a[0], a[2]);
        if (b > -(need + 3)) continue;
        const y = Math.min(Math.min(a[1], -need), b + 2.4);
        if (y > -need + 0.4) continue;
        pts.push([a[0], y, a[2]]);
      }
      return pts;
    };
    const park = function (x, z, need) {
      const b = bedAt(x, z);
      if (b > -(need + 3)) return null;
      const y = Math.min(-need, b + 2.4);
      return [[x, y, z], [x + 18, Math.min(y - 0.3, b + 2.2), z - 16], [x - 14, y, z + 12]];
    };
    // Signature bluntnose sixgill — SE basin, always present. Adult length, deep water only.
    {
      let pts = deepLane([[300, -9.5, -155], [275, -10.2, -175], [255, -9.0, -140], [285, -11.0, -190], [320, -9.6, -165], [290, -9.2, -130]], 8.5);
      if (pts.length < 2) pts = park(290, -160, 8.5) || [];
      if (pts.length > 1) school(16, 1, pts[0], 4.5, pts, 0);
    }
    {
      const pts = deepLane([[260, -8.5, -145], [240, -9.2, -170], [285, -8.8, -185], [310, -9.4, -150], [270, -8.6, -125]], 8);
      if (pts.length > 2) school(17, 1, pts[0], 2.2, pts, 0);
    }
    {
      let pts = deepLane([[330, -12.0, -180], [300, -13.0, -210], [270, -11.5, -195], [350, -12.4, -160]], 10);
      if (pts.length < 2) pts = park(320, -190, 10) || [];
      if (pts.length > 1) school(18, 1, pts[0], 5.2, pts, 0);
    }
    for (let i = 0; i < Math.round(1 + 0.8 * f); i++) {
      const pts = [];
      for (let j = 0; j < 6; j++) {
        const p = [240 + rnd() * 120, -10 - rnd() * 4, -200 + rnd() * 140], b = bedAt(p[0], p[2]);
        if (b > -12) continue;
        p[1] = Math.min(p[1], -9);
        p[1] = Math.max(p[1], b + 1.6);
        if (!pts.length || open(pts[pts.length - 1], p, 2.5)) pts.push(p);
      }
      if (pts.length > 2) school(19, 3 + ((rnd() * 4) | 0), pts[0], 1.6, pts, 0);
    }
    for (let i = 0; i < Math.round(1 + 0.7 * f); i++) {
      const pts = [];
      for (let j = 0; j < 6; j++) {
        const p = [200 + rnd() * 140, -8.5 - rnd() * 4, -80 + rnd() * 200], b = bedAt(p[0], p[2]);
        if (b > -11) continue;
        p[1] = Math.min(-7.5, b + 2.0);
        if (!pts.length || open(pts[pts.length - 1], p, 2.0)) pts.push(p);
      }
      if (pts.length > 2) school(20, 1 + ((rnd() * 2) | 0), pts[0], 1.8, pts, 0);
    }
    // The wreck sits in deep water. The sixgill patrols around it and does not climb into the shallows.
    if (reef.wrecks && reef.wrecks.length) {
      const w = reef.wrecks[0];
      const route = [
        [w.x + 42, -10.4, w.z - 18], [w.x + 28, -9.6, w.z - 12], [w.x + 16, -9.2, w.z + 4],
        [w.x + 22, -9.8, w.z + 16], [w.x + 40, -10.6, w.z + 8]
      ].map(function (p) {
        const b = bedAt(p[0], p[2]);
        return [p[0], Math.min(Math.max(p[1], b + 2.2), -8.0), p[2]];
      }).filter(function (p) { return bedAt(p[0], p[2]) < -10; });
      if (route.length > 2) school(16, 1, route[0], 4.2, route, 5);
    }
  };

  function DeepSeaLife(world, reef, q) {
    this.world = world;
    this.reef = reef;
    this.q = q;
    this.ready = true;
    this.schools = [];
  }
  DeepSeaLife.prototype.update = function () {};
  DeepSeaLife.prototype.collect = function (out) { return out || []; };
  DeepSeaLife.prototype.find = function () { return null; };
  g.DeepSeaLife = DeepSeaLife;
  g.__wwDeepSeaReady = true;
})(typeof globalThis !== 'undefined' ? globalThis : this);
