# Shoreline fluid v2 — stage 1

Energy-driven spray on the existing break, and a distance fade that does not delete the wave.

This is one stage. It does not replace the ocean, add SPH, or add a second water surface. `seaAt`, `shoreStep`, the lip, and `crestGrow` are unchanged. The wave does not read the camera.

## What changed

The shoreline branch of `vsDrops` (`source/shaders.js`) and the spray draw in `drawSwap` (`source/app.js`).

The old draw was a fixed 2304 quads. A stride turned most of them off, and a `step` popped the rest on. They were gone by about 36–52 m.

Now each world cell in a 28×28 window holds three sprites that share one break sample:

| Kind | When it appears | How it moves | When it fades |
| --- | --- | --- | --- |
| Foam sheet | Collapse above ~0.06 | Stays on the surface, follows shore velocity | Still visible out toward ~95 m, and the quad grows so it reads as a patch |
| Droplet | Above ~0.16 | Inherits the break direction, then falls | Gone by ~72 m |
| Mist | Above ~0.28 | Short, soft | Gone by ~32 m |

A calm cell stays at force 0. A steepening crest gets sheets first. Droplets and mist wait for the collapse. That gate is `smoothstep`, and so is the size, so a sprite grows in instead of popping.

The window still follows the camera, which is how a fixed budget covers the beach you are looking at. The hash is the world cell, so a cell keeps its phase as the camera moves and a different instance picks it up. The outer two cells of the window fade with `smoothstep(0, 2.2, edge)`, so a row entering the window does not appear at full strength.

Presets, on the existing quality object:

| Preset | Sprites | What the extra ones are |
| --- | --- | --- |
| low | 2352 | One sheet, one droplet, one mist per cell |
| med | 4704 | A second trio in the same cells |
| high | 7056 | A third trio |

There is no separate ultra preset. High is the top of the existing three. Rain and motes still use `q.drops`.

`source/spray-lod.mjs` is the same fade the shader uses. `source/spray-lod.test.mjs` checks the order (mist before droplets before sheets), that a half-meter step of the ramp stays under 0.05, that walking back in gives the same values, that the border fades, that a calm collapse emits nothing, and that the shader and the presets still contain those numbers. It does not render a frame.

## What this is not

- Not a 3D particle fluid and not SPH. The sprites are rebuilt from the wave and the shore fields every frame. They have no stored position.
- Not a change to simulation resolution. `breakerEvt` still samples `seaAt` and `shoreFetch`. Distance changes opacity and size only.
- Not a fix for the shallow foam stripe in `foamDens`. Surface foam is still the analytic field from the previous shore-face work.
- Not a stored hysteresis level. The ramp is wide and the same in both directions, which is what a stateless sprite can do.
- Not a measured GPU cost. More cells in the surf band now call `breakerEvt`, because the stride no longer skips them. Low is 2352 vertices instead of 2304. Medium and high add full extra passes over the same window. Frame time, overdraw, and memory on a discrete GPU were not measured.
- Not visual acceptance. A SwiftShader still, if one is attached later, is a headless check only.

## Why the first stills were thin

`fsDrops` softens form 2 with a noise break and a 0.72 factor, then fades a sprite toward the scene depth. A foam sheet lies on the water, so that depth term used to multiply it by about 0.3. Airborne droplets sit in front of the surface and were not hit the same way. The coplanar bias is now +0.72 over 0.9 m, so a sheet on the surface stays, and one that sinks behind it still fades. The noise break is unchanged, so the quad is not a hard disc.

Sheet size is `0.2 + 0.32 * life` meters and the vertex alpha cap is 0.5, before the fragment factors. Droplets stay smaller (`0.03 + 0.06 * life`, cap 0.2) so they do not become a second white layer.

## Stills

SwiftShader, `?read`, quality low, gusts, Palm Beach `shot=1`, frame 32, `dyaw=-0.55`, `dpitch=-0.28`, `fwd=2`. Not a real-GPU accept. Not an A/B against the shore-face pair: that pair is a different resolution and it stays in `media/shore-crash/`.

`media/shore-fluid/crest.png` is that beach camera, 691×326. It was written again after the coplanar bias change and came out the same length, 500204 bytes, so this frame did not move. A high-pass along the water rows of the first large crest (y = 90, 120, 150, 180, 210) had no repeating peak at lags 2–12. That is the dotted-lattice check. It is not a density measurement, and it does not show the bias change.

`media/shore-fluid/mid.png` is the same beach raised 8 m, pitch near the horizon, from the build before the coplanar bias. At that height most of the water is past the mist and droplet ramps, so the particle layer is supposed to be gone and the surface foam field is what remains. Rows y = 140, 170, 200, 230 have local contrast and no short-period autocorrelation peak. The straight foam on that frame is the existing `foamDens` field, which this stage did not retune. A step of `fwd=-28` walked into the trees and was discarded.

## Shore surface

The inner breaker was a face of about 70 degrees on the existing mesh. That is a row of hard edges, which is what the beach view was showing. The long wave's shoreward side was about 64 degrees. Both now ease down over a few metres. A cut of the inner face, amplitude held at 1, goes from about 1.45 at the crest to about 0.3 at 1.5 m shoreward, and the steepest step on that cut is under 50 degrees. The lip shift stays under 0.36 m.

The waterline no longer lifts every positive crest to full height in the last metre. On a gentle beach that "last metre" is still only shin-deep, so the sheet also thins with the actual water depth. A full crest in that depth is a wall. The sideways shift eases off with it, so the wash does not fold. The face keeps its height once the water is deep enough to hold it.

Shading in shallow water uses the analytic normal. The vertex normal is the polygon, and mixing it in along the beach was drawing every edge. Deep water past 90 m may still take a little of the mesh.

The shallow foam term that painted a band wherever the water was thin is weaker, wider, and broken up by the same noise the lace already uses. The toe foam that followed the crest is wider and about a third as strong. It is not a new foam simulation.

A SwiftShader readback of the same beach camera, after this, is `media/shore-fluid/crest.png` (504258 bytes, 691×326). The frame before the slope change is `crest-before.png`. A vertical cut through the wash has high-pass standard deviation under 1, and the strongest row-to-row rhythm is a correlation of 0.36 at 12 pixels. That is not a sawtooth. It is also not a real-GPU accept, and it does not prove the distant mesh is fine. Cells past the near shore are still the old grid. A finer wash mesh was tried and taken back out: the shader gate's device-recovery step then failed with SwiftShader's "external Instance reference no longer exists" after the page was already playing. The same step had passed on the slope change alone, and it failed again after the mesh was restored. The page reached playing and a frame was read back. The recovery step is not green on this commit.

## Foam on the wash

The shallow term in `foamDens` used to light up wherever the water was thin, which is a band along the beach. It now follows the collapsing face. Gaps open along the crest (`sheetK`), and `foamCover` is sampled at a point carried by the shore velocity, or by the wave heading when the solver does not own the cell. The mix into the water colour is still `foam * 0.62`. Foam sheets in the spray draw lie on the water and stretch along the break. Droplets and mist stay camera-facing and leave the surface. One mesh. `vsShore` and `vsBreaker` stay in the shader and are not compiled.

## Still open

A persistent particle buffer, if a later stage can show it is cheaper than sampling `seaAt` in the vertex shader. Real-GPU before/after at one seed, camera, light, and resolution, including a frame after the coplanar fade. Long-session memory: these sprites do not allocate per frame; that was not soak-tested. GPU frame time and overdraw were not measured. The WGSL gate recovered a device loss once on SwiftShader (`reason: unknown`), which is the same recovery the shore-face run saw, not a new compile error. The gate's thermal sample (early 10 ms, late 23 ms) is that hook, not a particle benchmark.
