# Shoreline fluid baseline

Audited at `191813c` (shore face already on the one water mesh). This is the system the fluid pass started from. No new particle solver was added before this audit.

SwiftShader stills of that shore face live in the agent store at `media/shore-crash/`. They are not a real-GPU accept, and they are not a particle study. Discrete-GPU frame time, overdraw, and particle cost were not measured.

## What is actually simulated

| Piece | Where | What it does |
| --- | --- | --- |
| Open-ocean height | `source/ocean.js` FFT, sampled as `oceanTap` | Three Tessendorf cascades. Not a particle fluid. |
| Nearshore wave | `seaAt` in `source/shaders.js` | Gerstner plus the shore face: the long wave pitches and drops, a 15 m inner breaker does the same in the wash, a lip of at most 0.36 m (0.3 m on the inner breaker) is stored in `Sea.lip`. One heightfield. It cannot tube. |
| Drawn water | `waterSurf` / `vsWater` | One camera-centered mesh. The lip is applied with the height scale, not the horizontal crush. `crestGrow` keeps a positive crest from being flattened onto the sand. |
| Shore solver | `shoreStep` in `source/shore.js` | A shallow-water step on `shoreTex`: height, velocity, foam, wetness. The visible ocean mesh does not use this height. Terrain uses it for wet sand and wash. |
| Break signal | `breakerEvt` in `source/shaders.js` | In a depth belt, samples `seaAt` and `shoreFetch`. `collapse`, `curl`, slope, `S.brk`, and shore foam/speed. Outside the belt it returns zeros. |
| Surface foam | `foamCover`, `foamDens` in `fsWater` | Analytic foam on the water shader. Driven by whitecaps and `S.brk`. One term still paints foam anywhere the water is shallow and `S.brk` is up, which can read as a stripe. |
| Spray quads | `vsDrops` / `fsDrops`, drawn from `drawSwap` in `source/app.js` | Instanced camera-facing quads. Not a stored particle buffer. |

`vsShore` exists and is not drawn. `vsBreaker` is a stub and is not drawn. Quality `breaker: [64, 8]` / `[96, 10]` / `[128, 12]` is that unused ribbon, not the spray.

## The particle emitter

`drawSwap` always draws `pass.draw(6, 2304, 0, 60000)`. `q.drops` scales rain and motes only. There is no spray quality field.

Instance index `k = ii - 60000` maps to a cell on a 3.6 m lattice that follows the camera. Life is `fract(time * rate + hash)`, so the sprite is rebuilt every frame. There is no persistent id beyond that hash.

Three behaviors were packed into those 2304 quads:

- A stride kept every 4th spray slot in calm weather and every 2nd when `stormOpen > 0.45`. That is a step, not a fade.
- Mist slots (`k % 3 == 2`) stayed eligible.
- `breakerEvt` ran only for slots the stride kept and only inside the depth band.

A slot below the force threshold was scaled with `step`, so it popped from nothing to full size. Alpha carried another hard window: spray was gone by about 36 m and the larger sprite by about 52 m (`smoothstep` from those distances down to 10 m). Past that, the only whitewater was the surface foam shader.

Motion already inherited the break direction and, inside the solver, shore velocity, then a ballistic rise. Foam on the water surface is the shader field, not these quads.

## What a still could show

1. Approaching swell: low `S.brk`, so almost no spray. The face is the heightfield.
2. Breaking crest: spray only in cells the stride kept, and only while collapse is up.
3. Impact: shore foam and speed can raise `force` inside the solver domain.
4. Whitewater on the shallows: mostly `foamDens` on the water, plus whatever slots survived the stride.
5. Retreat: spray life ends; surface foam decays with `foamCover` and the solver's foam decay. The two are not the same field.
6. Camera from close to far: the quads fade out by roughly 36–52 m. The wave mesh does not change with that fade. The grid also jumps when the camera crosses a 3.6 m cell, because the lattice is rebuilt from `floor(camera / 3.6)`.

## Gaps this baseline leaves

- Density is a binary stride, not the energy of the break.
- Far water loses the particle layer on a short ramp. The break silhouette depends on surface foam alone.
- Size pops with `step`.
- The same budget is spent on cells the stride happens to keep, including weak ones, while a strong crest in an off-slot gets nothing.
- No separate foam-sheet, droplet, and mist lifetimes.
- No measured GPU cost, draw-call breakdown, or overdraw. One instanced draw of 2304 quads, plus rain and motes when weather asks for them.
