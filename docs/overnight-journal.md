# Overnight journal

Branch `cursor/overnight-shore-141b`, from `main` at `c43e7c5` (rain in the ground). Not a merge, not a deploy, not an owner acceptance. SwiftShader stills are headless only.

One water mesh. `vsShore` and `vsBreaker` stay clipped off and are not compiled. No fin and no ribbon.

Size gates: critical gzip warns at 220 KiB, target 250, fails at 1024. Page gzip target 400. Brotli target 350.

## Cycle 1 — shore pitch, run-up, backwash

The whole-island shore wave already leaned a little and never folded. The face now pitches onshore by at most 0.28 m, drops as it meets the beach, and a thin sheet runs up inside the existing −1.4 m band and drains back seaward. Open sea past 26 m is unchanged. The shared crest skew (`0.54 * shoal`, `ph1 - skew * sin(ph1)`) stays, so the FLIP patch and the mesh still share one formula.

The lip a single height cannot fold is spray. Kind 0 lies on the water along the break. Kind 1 is the droplet that leaves the crest and falls. Kind 2 is mist above that.

## Cycle 2 — stripes and facets

From above, crest, bore, and swash were three bright lines of constant shore distance. The swash no longer adds foam. Crest and bore are broken along the coast, and the colour uses the lace only, so a raw band is not painted back in.

The crest formula is unchanged. Near shore the mesh height is a rounder mix of that wave, the sideways throw fades in the last few metres, and wide overhead cells ease the sample. Shin-deep vertices lie down so the waterline is not a wall of polygon edges. One mesh.

## Cycle 3 — one sheet, not two

`fsFluidShade` is a second water surface. It stays in the shader and is not compiled or drawn. The screen-space pass that built it is not encoded. The shore solver still runs. Its velocity nudges the existing water vertices in the feather, its foam rides that mesh through the same along-shore gaps, and its wet sand stays on the beach. `vsShore` and `vsBreaker` stay uncompiled. One height cannot overturn. The pitch is a fold of these vertices, at most 0.28 m.

## Cycle 4 — lighting on the coarse rings

The height is already rounded. From above, the analytic slope still lights each wide cell as a facet. The lighting normal eases toward vertical where the pixel footprint is coarse and the shore wave owns the sample. Same mesh. Foam stays the broken lace.

## Still

The overhead still was not written. SwiftShader did not finish the first water frame. The page sets `__gpuerr` to `read timeout` while the stage is still `copy`, at 15 minutes and again at 22. A shorter try, one frame at 160×90 with `rf=1`, stayed in `copy` for 6 minutes and was stopped. The readback copy is its own submit. The frame itself is what does not return. Not a real-GPU accept.

## Still open

Ocean shading on the FFT sheet beyond this coarse-ring ease. Dolphin leap, sharks, schools, and whales wait until a still shows the break, run-up, and backwash as one sheet. One convincing wave beats more animals.
