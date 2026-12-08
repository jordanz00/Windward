## Unreleased — Photorealism Phase 1 PBR materials / presets (2026-12-08)

Not a visual sign-off. No Mac / discrete-GPU eye-check. SwiftShader ≠ visual PASS. Owner-authorized land after Grok PASS (Mac hold lifted). Binds to `docs/photorealism-rendering-audit.md` §9 Phase 1 + `docs/photorealism-material-library.md` on tip `2161c60`. Preserves FFT ocean / FLIP shoreline, single-HTML pack, deterministic gen. No texture packs / metallic invent / engine rewrite.

### What changed
- Shared WGSL `Material` + `materialLook` / `materialRough` / `materialF0` / `materialAlbedo`.
- `evalBRDF` assembles dielectric response; `shade()` and `shadeMaterial()` use it.
- Preset library: sand / wet sand / rock / cliff / leaf / bark / grass / coral / seabed.
- `fsTerrain` / `fsMesh` / `fsGrass` route through Material presets; seabed `rough` feeds `matPresetSeabed`.
- `Frame.mat` stays water optics only (documented). Look-space albedo — NOT calibrated `baseColor`.
- `material-check.mjs` + health-gate lock F0/rough energy + preset surface.

### Visual claim
**UNVERIFIED** until real-GPU stills (forest / coast / ocean / underwater).

## Unreleased — Photorealism P0-C water optics coherence (2026-12-08)

Not a visual sign-off. No Mac / discrete-GPU eye-check. SwiftShader ≠ visual PASS. Owner-only merge/Pages. Binds to `docs/photorealism-rendering-audit.md` §10 **P0-C** on tip `4f65a02`. Preserves FFT ocean / FLIP shoreline, single-HTML pack, deterministic gen. Not numbered Phase 1 PBR / textures.

### What changed
- `present()` UW HDR lift `0.14→0.11` so caustic peak × display grade stays coherent with the surface Fresnel window.
- `shade()`: primary caustic yields to AG path as `underK` rises (no double energy); AG caustic peak `2.15→1.65`.
- `fsWater`: thin sheet over sand eases Fresnel/glitter toward wet-sand F0 (meets P0-B terrain wet film).
- `underwater.js`: `uwCaustic` gain `1.18→1.05`; god-ray scatter `0.056→0.048`. FFT lens web unchanged.
- `ocean-optics-check.mjs` locks the P0-C coherence contract.

### Visual claim
**UNVERIFIED** until real-GPU stills (open sea / shore / underwater caustics).

## Unreleased — Photorealism P0-B terrain / shore silhouette (2026-12-08)

Not a visual sign-off. No Mac / discrete-GPU eye-check. SwiftShader ≠ visual PASS. Owner-only merge/Pages. Binds to `docs/photorealism-rendering-audit.md` §10 **P0-B** on tip `3e9e26a`. Preserves FFT ocean, single-HTML pack, deterministic gen. Not numbered Phase 1 PBR / textures.

### What changed
- `island.js`: headland nose toe fade, `shoreSilhouette` cliff-toe bevel + seaward rock apron, dry foreshore continuity, wet-sand meso cusp in `beachDetail` (±6 cm). Frozen wet-strand / open-sea / wreck locks unchanged.
- `shaders.js` `fsTerrain`: cliff-toe normal bevel + shore-following wet-sand cusp microrelief (look-space pore bands). No texture atlases.
- `terrain-zone-check.mjs` locks the P0-B contract + north headland silhouette band.

### Visual claim
**UNVERIFIED** until real-GPU stills (coast / headland / wet sand). Smooth continuous LOD; no hard water/shore geometry cuts in this pass.

## Unreleased — Photorealism P0-A lighting contract (2026-12-08)

Not a visual sign-off. No Mac / discrete-GPU eye-check. SwiftShader ≠ visual PASS. Owner-only merge/Pages. Binds to `docs/photorealism-rendering-audit.md` §10 **P0-A** on tip `4324190`. Preserves FFT ocean, single-HTML pack, deterministic gen. Not numbered Phase 1 PBR / textures.

### What changed
- Documented Frame lighting units (sunCol / exposure / amb / day / lit / disc) in `shaders.js` + `envWrite`.
- Extracted shared BRDF helpers (`dielectricRough`, `dielectricF0`, `lookAlbedo`) and sun/hemi accessors; `shade()` uses them. Ground bounce shares `F.lit.y` with baked hemi. Removed opaque `skyIrr * 1.08` fudge.
- Honest display path: `present()` labeled production; uwDebug tonemap-only / raw-linear exits labeled **NON-PRODUCTION**. Milder tonemap lift/contrast/desat and softer vignette/mid-sat; bloom `0.16→0.12` (not cinematic wash).
- `light-check.mjs` locks the P0-A contract + display-exit inventory.

### Visual claim
**UNVERIFIED** until real-GPU stills (noon / golden / overcast / underwater).

## Unreleased — one gust through the vegetation (2026-12-05)

Not a visual sign-off. Headless Chrome on SwiftShader is not Jordan's GPU. This did not merge and did not push Pages. Rebased on Origin `eb5c365` (shore wash, then softer shadows and bloom). Leaf F0 stays **0.007**, leaf spec gain stays **0.04**, crown gloss stays **0**. `windAt` speed is the same expression. Ocean η and the underwater fog integral were not edited. `present()` is still the only display grade.

### What changed
- Grass, crowns, shadows, and a perched animal share one travelling gust (`windPhase` / `envWindPhase`) in the same frame as `windAt`. A row across the trades leans together. The crest arrives downwind later. Taller crowns lag that crest. A plant id only nicks the phase.
- The short crest fades from 32 m to 96 m. Leaf flutter and tip sway are the close band, 16–58 m, and they ride that same crest. `grassGust` is the bend for both the blade and its shadow.
- Lee of the placement trades (`windShelter`, heading 0.36) thickens the meadow and adds a seeded fern and shrub pocket. The palm row and the forest RNG are untouched.

### This run (2026-12-05, evening, America/New_York)

Rebased on Origin `eb5c365`. Page SHA-256 `229fdf0082035c6abd68f294fcd12fe8df7ba691a6877d8724d4ce80fb78e5d0`. Build id `18b63d4288bd0da9`. `criticalGzip` **234.5 KiB** (was **233.9** on `eb5c365`; warn at 220, target 250, cap 1024). Caps were not raised. Status `warn`.

| Gate | Result |
| --- | --- |
| `node source/wind-check.mjs` | passed. Speed field unchanged. Crosswind crowns agree. Short crest drops with distance. |
| `node source/world-gen-check.mjs` | passed. Shelter locks hold. Mesh bytes unchanged. |
| `node source/light-check.mjs` | passed. Leaf F0 0.007. `present()` still the one grade. Penumbra and bloom numbers hold. |
| `node source/ocean-check.mjs` | passed. Open-sea η unchanged. |
| `node source/budget-gate.mjs` | passed, `status=warn`. `criticalGzip` **234.5 KiB** |
| `node source/wgsl-gate.mjs` | STATIC OK, LOAD OK `playing:true`. Ready **4,999 ms**. Pipelines **4,972 ms**. Device-loss `attempts: 1`. SwiftShader |

Beach stills are headless SwiftShader, 345×194, `q=low`, `shot=1&vp=1`, clear, 16.5 h. Before is `eb5c365` (`9d611687…`). After is this page. Mean absolute difference 7.91 / 255, 26.5% of pixels moved by more than 8, green pixels 16.96. The headland frame (`vp=7`) reached `playing` and stayed on `copyTextureToBuffer` until the 420 s read timeout, so that view has no still. These frames are not a discrete-GPU sign-off.

## Unreleased — one water column, one foam light (2026-12-05)

Not a visual sign-off. Jordan's M1 Pro has not seen this page. Stills are headless Chrome on SwiftShader (`?read` `__png`, `q=low`, about 460×259). They are not a discrete-GPU accept. `present()` is unchanged and is still the only display grade. The blit still softens the silhouette and adds the linear bloom, then calls `present()` once. Leaf F0 stays **0.007**. The underwater fog integral, including the removed 25 m tiles, is unchanged. Open-sea η is unchanged. The FFT evolve and the FLIP shoreline solver are unchanged. This did not merge and did not push Pages. Rebased on Origin `eb5c365` (shore wash plus the lighting pass).

### What changed
- The FFT sheet and the FLIP sheet share `waterColumn`. Absorption is `W_KD` (about **9.2** on the open bed, **10.6** on sand) plus a blue-green scatter. A 12 cm path still transmits the bed (**0.914 / 0.969 / 0.977**). At 6 m red is gone and blue-green remains (**0.011 / 0.205 / 0.307**). A sheet thinner than about **0.6 m** on sand stays the sand (transmission floor **0.78, 0.80, 0.76**). A 1.2 m path on sand is the column.
- Foam on both sheets is `foamShade`: sun on the lit side, sky in shadow, albedo **0.94, 0.95, 0.92**. The old cyan shadow **0.54, 0.68, 0.72** is gone. Cover is unchanged: open-sea whitecaps stay `foam * 0.86`, and FLIP foam on sand stays the lace mix at **0.92**.
- Crest glow is `exp(-W_KD * 28)` so the same absorption tints the crest (**0.113 / 0.540 / 0.676**). The FLIP glow still only hits an elevated face over open water.
- In the ownership feather the spectral height meets the FLIP free surface. Open sea and the owned interior do not retarget η. Spectral slopes quiet by `1 - fOwn * 0.65`. Solver foam is taken into the FFT sheet only inside that feather. Far-ocean foam uses the same albedo.

### This run (2026-12-05, evening, America/New_York)

Page SHA-256 `cc7ecad8feddc54467962c80651ea51348d1b17144264e9d4aedef8354ad57b6`. Build id `1edb0433dbb4a37c`. `criticalGzip` **234.1 KiB** (warn at 220, target 250, cap 1024). Caps were not raised. Status `warn`. `pageGzip` **262.3 KiB**. `pageBrotli` **220.7 KiB**.

| Gate | Result |
| --- | --- |
| `node source/ocean-optics-check.mjs` | passed. Column, sheet, crest tint, lace, and the feather locks above |
| `node source/ocean-check.mjs` | passed. Travel corr **0.861**, whitecap **1.60%**, shore RMSE **0.127 → 0**. Open-sea η at t=0 unchanged |
| `node source/light-check.mjs` | passed. Fresnel, penumbra, bloom, `present()`, leaf F0, 25 m fog ban |
| `node source/underwater-check.mjs` | passed. Look-up fog is not 25 m cells |
| `node source/wgsl-gate.mjs` | STATIC OK, LOAD OK `playing:true`. Ready **5,062 ms**. Pipelines **5,033 ms**. Device-loss `attempts: 1`. SwiftShader |
| `node source/health-gate.mjs` | **21/21** (adds `ocean-optics-check.mjs`) |
| `node source/budget-gate.mjs` | passed, `status=warn`. Caps not raised |
| `node source/security-gate.mjs` | passed |

Headless Chrome on SwiftShader returned three `__png` frames at 460×259 (`q=low`, `?read`, frame 8): Palm Beach, offshore, and the lagoon shallows. Each sat on `copyTextureToBuffer` for a few minutes before `mapAsync` finished. That is not a look accept.

## Unreleased — ?perf drain bound and pass timestamps (2026-12-05)

Not a visual sign-off. No shader, ocean, terrain, or foliage edit. `present()` is untouched. Leaf F0 and the underwater fog integral, including the removed 25 m tiles, are untouched. No Pages push. SwiftShader is a software renderer. The 752 ms figure below is the drain cap, not a frame time and not a GPU time.

Baseline is Origin `eb5c365` (live page SHA-256 `9d61168797141e5f8e5345a1ce4edad1bf65f0d7f3fbca762f469b8269f7cb39`, 757,662 bytes, page gzip 262.6 KiB).

### What changed
- `?perf` still waits on `onSubmittedWorkDone()`, now through `wwPerfWait` with a **750 ms** cap. A miss stores state `timeout` and wait **0**. The cap is not written into `__gpuMs`.
- Behind `?perf` only, ocean (the existing encode argument), shadow, cloud, and air write timestamp pairs. `wwPassReads` turns 0, a negative delta, or a spike at or above 10 s into `null`. Shore and the sky bake are not in that set. The scene-to-swap span is unchanged.
- `health-gate` runs `perf-drain-check` (21 checks). The pre-commit hook and the budget workflow run `node source/health-gate.mjs` (no browser).

### This run (2026-12-05, night, America/New_York)

Page SHA-256 `a29addc66025d214438ef826293435da9ef9c55a89e4f95077bb169d110fa86a`. **760,428** bytes. Build id `310f13acff1a89e3` (FNV-1a). `criticalGzip` **234.9 KiB** (warn at 220, target 250, cap 1024). Page gzip **263.2 KiB**. Page brotli **221.4 KiB**. Caps were not raised.

| Gate | Result |
| --- | --- |
| `node source/health-gate.mjs` | **21/21** |
| `node source/perf-drain-check.mjs` | passed. A 750 ms miss stores 0 |
| `node source/wgsl-gate.mjs` | STATIC OK, LOAD OK `playing:true`. Ready **5,324 ms**. Pipelines **5,294 ms**. Device-loss `attempts: 1`. SwiftShader |
| `node source/perf-bench.mjs --mode perf --presets low --frames 8` | **14** frames, `errors=0`, `extNet=0`, systems **5/5**. Drain state **timeout**. Pass state **unresolved**. GPU timestamp **unresolved**. Ready **5,931 ms**. Submit interval **752 ms** is the cap |
| `node source/perf-bench.mjs --mode headless-read --presets low --frames 8` | OK. Ready **5,119 ms**. CPU avg **0.75 ms**. Submit interval **16.69 ms**. Drain `n/a`. Passes `n/a`. Draws **303.5**. GPU timestamp unresolved |

## Unreleased — multi-scale terrain materials (2026-12-05)

Not a visual sign-off. Rebased on Origin `eb5c365` after the shore sheet (`a7e60d6`) and the shadow/bloom pass. `present()` is that commit's function and is still the only display grade. The swash sheet (`washFilm`, `washDamp`, the clear-water tongue) is unchanged. Leaf F0 stays **0.007**. The underwater fog integral and the removed 25 m tiles are unchanged. The coast heightfield and its seeds are unchanged. No Pages push.

No page frame from this machine. Headless Chrome on SwiftShader reached `playing:true`. A swapchain present destroys the device. `?read` reaches `__stage=copy`, then `mapAsync` does not resolve. That is the same stall as the lighting pass. Jordan's GPU has not seen this page.

### What changed
- Sand, soil, moss, and cliff rock are domain-warped value noise: broad provinces, mid crumbs and ripples, fine grain, and a close micro grain. No textures.
- Dry backshore stays warm. A ragged capillary fringe follows `dampLine`. Saturated sand below that line darkens warm. The moving tongue above the tide line is still the swash sheet.
- Cliff faces get near-horizontal beds (basalt, a thin iron seam, pale tuff) and two joint sets, in colour and in the slope normal. Softer beds take moss where they still face the sky. Mid slopes pick up talus of the same rock. Forest-floor moss is a cushion, not a flat tint. A second wind ripple and a non-square coarse grain sit on the dry sand.

### This run (2026-12-05, evening, America/New_York)

Page SHA-256 `5555fb71559b1895868073c2bebe538c6cd773557c15c83f3ca3d5504d8b0c61`. Build id `f32d9634098c6d5f` (FNV-1a). `criticalGzip` **234.8 KiB** (was **233.9** on `eb5c365`; warn at 220, target 250, cap 1024). Caps were not raised. Status `warn`. Parent page SHA-256 `9d61168797141e5f8e5345a1ce4edad1bf65f0d7f3fbca762f469b8269f7cb39`.

| Gate | Result |
| --- | --- |
| `node source/build.mjs` | exit 0, id `f32d9634098c6d5f` |
| `node source/terrain-zone-check.mjs` | passed. Open sea, wreck hollows, high ground, and the wet strand unchanged (max abs **4.48e-10**) |
| `node source/light-check.mjs` | passed. `present()` still the one grade. Blit still finishes in `present()`. Leaf F0 **0.007**. 25 m fog-tile ban stays |
| `node source/wgsl-gate.mjs` | STATIC OK, LOAD OK `playing:true`. Ready **5,270 ms**. Pipelines **5,243 ms**. Terrain pipe **5,236 ms**. Device-loss `attempts: 1`. SwiftShader |


## Unreleased — shadows, silhouette AA, linear bloom (2026-12-05)

Not a visual sign-off. `present()` is unchanged and is still the only display grade. This pass does not add an exposure or a tone curve. Leaf F0 stays **0.007**. The underwater fog integral, including the removed 25 m tiles, is unchanged. No Pages push.

### What changed
- Shadow filters are an 8-tap disc whose radius follows the gap to the occluder. With no gap the landed radii stay: near **3.6** texels off the ground and **1.25** at the foot, far **2.6** and **1.15**. A 2 m gap on the near map opens to about **4.6** texels and still caps at **2.4** on the foot. A 40 m gap on the far map opens to about **5.4** texels, under the **5.5** cap. Sunlit pixels with no blocker keep a single tap.
- The scene blit softens a one-pixel depth silhouette in linear light (mix **0.48** at one sample, **0.14** when MSAA is 4), then adds a 9-tap glow for energy above the same **1.15** knee `present()` already shoulders. One hot tap at luma 4 contributes about **0.013** of that color. The sum goes through `present()` once.

### This run (2026-12-05, evening, America/New_York)

Restacked on Origin `a7e60d6` (shore wash). `present()` is that commit's function. The swash sheet from that commit stays. Page SHA-256 `9d61168797141e5f8e5345a1ce4edad1bf65f0d7f3fbca762f469b8269f7cb39`. Build id `f6d7cfca6bc1196e`. `criticalGzip` **233.9 KiB** (was **233.0** on `a7e60d6`; warn at 220, target 250, cap 1024). Caps were not raised. SwiftShader load reached `playing: true` (ready **5,121 ms**). Not a discrete-GPU sign-off. No Pages push.
## Unreleased — shore wash on the shared grade (2026-12-05)

Not a visual sign-off. Headless Chrome on SwiftShader reached `playing:true` and stayed on `copyTextureToBuffer` with no `__png`. Jordan's M1 Pro has not seen this page. This did not merge and did not push Pages. Sits on the photoreal materials commit (`present()`, matte solids, warm sand). `tonemap` itself is unchanged. The underwater fog integral and the "No 25 m floor() tiles" comment are unchanged. Open-sea η is unchanged. Framed-afternoon key stays `[1.98, 1.82, 1.51]`.

### What changed
- The swash sheet is clear water. Foam is the crest, the bore in the water, and lace at the runup tip. The shore sheet keeps the sand-sheet transmission and lowers Fresnel on that sheet, and partial foam on sand stays translucent.
- The moving tongue darkens sand only above the static tide line, in the same warm pore colour, and sets `shade()` gloss so the film is the shared water F0. A Fresnel mirror of `skyReflect` is stronger on that upper tongue than on the tide line `shade()` already lights. Lace is white foam through `shade()`. The berm above bed 0.46 stays dry unless it is raining.
- Sky: `hazeColor` stays the one view-facing sample from the materials pass. A horizon lift of `F.disc * sunT` times a ground albedo dies within about four degrees and does not touch `sunT`. The low-sun zenith push is milder and still zero above about 24°. The solar limb is darker. Fair cumulus is a little less white. Mie and Chapman are the same.

### This run (2026-12-05, evening, America/New_York)

Rebased on Origin `main` `1c7e48f` (photoreal materials). Page SHA-256 `ffd60827e46239b7f4f39f068024aa9919a633f5413a8a328a20fff844426115`. Build id `3718a559f114f25c` (FNV-1a). `criticalGzip` **233.0 KiB**, **17.0 KiB** under the **250 KiB** target, under the **1024 KiB** cap. Caps were not raised. Status `warn`.

| Gate | Result |
| --- | --- |
| `node source/build.mjs` | exit 0, id `3718a559f114f25c`, reproducible |
| `node source/health-gate.mjs` | **20/20** |
| `node source/ocean-check.mjs` | passed. Travel corr **0.861**, whitecap **1.60%**, shore RMSE **0.127 → 0**. Open-sea η at t=0 unchanged |
| `node source/sky-check.mjs` | passed. Framed afternoon key stays **[1.98, 1.82, 1.51]** |
| `node source/underwater-check.mjs` | passed. Look-up fog is not binned into 25 m cells |
| `node source/light-check.mjs` | passed. Open-sea Fresnel unchanged |
| `node source/wgsl-gate.mjs` | STATIC OK, LOAD OK `playing:true`. Ready **6,194 ms**. Pipelines **6,168 ms**. Device-loss `attempts: 1`. SwiftShader |
| `node source/budget-gate.mjs` | passed, `status=warn`. `pageGzip` **261.4 KiB**. `pageBrotli` **219.7 KiB** |

Base page (Origin `1c7e48f`) SHA-256 `25cf77fe3fbb5e033603452623d34d078c1b5e723e0899d936d1d6a4f98c08dd`. No page frame from this machine.

## Unreleased — photoreal materials on the shared grade (2026-12-05)

Not a visual sign-off. Headless Chrome on SwiftShader reached `playing` and then sat on `copyTextureToBuffer` (`__stage=copy`) for more than two minutes with the GPU busy, including after new frames were stopped. No before/after page frame from this machine. Jordan's discrete GPU has not seen this page. This did not merge and did not push Pages. Rebased on Origin `11c0abc` (foliage). Leaf F0 stays **0.007**, leaf spec gain stays **0.04**, leaf gloss stays **0**. The underwater fog integral and the "No 25 m floor() tiles" comment are unchanged.

Phase 01 of the AAA graphics plan is still open on main. This pass does not add an exposure or a tone curve. `present()` is the one display grade: `tonemap` (which multiplies `F.exposure`) plus the highlight shoulder, vignette, and mid contrast that used to live only in `fsBlit`. Water, the shore sheet, spray, and insects call that same function. Debug views still call `tonemap` alone.

### What changed
- Solid surfaces only (`leaf < 0.05`): dry roughness **0.82 → 0.90**, spec gain **2.15 → 1.05**, sky Fresnel gain **1.12 → 0.55**. A wet film uses F0 **0.02** and roughness down to about **0.24**, not the old gloss F0 **0.085**.
- Beach sand wetness is a warm darkening (`0.40, 0.36, 0.30`), not the cyan `0.52, 0.60, 0.64`. Swash crush eases from **0.36** to **0.62** so the film is not tar. The shore highlight is water-tight (power **48–160**) and only below **0.22 m**.
- Rock gets a pore darkening and a second normal octave on slopes steeper than **0.32**. Cliff gloss drops from **0.12** to **0.04**.
- Thin water over sand (FFT sheet under **0.55 m** on a bed above **−0.12 m**, and the shore sheet when thickness is under **0.62**) transmits more and scatters toward the sand color. Swash foam on that sheet drops from **0.48** to **0.22**.
- Near-shadow filter radius is **3.6 texels** off the ground and **1.25** at the foot. Floor sun bias **0.003 → 0.0018**. Far map **2.6 → 1.15** texels the same way. Solid contact AO on flat ground stays about **0.66** (was **0.68**) and creases darken more (**0.34** vs **0.18**).
- Extra aerial veil scales with how level the view is (`1` at the horizon, **0.28** on a steep ray). `pathKeep` is unchanged. `hazeColor` is one view-facing sky sample.

### Formula check (CPU, not a picture)
Dry solid rough **0.90** (was **0.82**). Wet-film rough at gloss 1 **0.238** (was **0.198** with F0 **0.085**). Flat solid contact at the ground **0.66**. Level-view veil weight **1**, ray at 24° **0.28**. Leaf branch strings `0.007`, `mix(2.15, 0.04, leafK)`, `mix(1.12, 0.03, leafK)` still select the foliage values. `present()` is the only display grade on the scene blit, both water sheets, spray, and insects.

### This run (2026-12-05, evening, America/New_York)

Page SHA-256 `25cf77fe3fbb5e033603452623d34d078c1b5e723e0899d936d1d6a4f98c08dd`. Build id `58ed45eed88a8a9c`. `criticalGzip` **232.6 KiB** (warn at 220, target 250, cap 1024). Caps were not raised. Status `warn`. Base is Origin `11c0abc`.

| Gate | Result |
| --- | --- |
| `node source/build.mjs` | exit 0, id `58ed45eed88a8a9c` |
| `node source/light-check.mjs` | passed. Open-sea Fresnel unchanged |
| `node source/underwater-check.mjs` | passed. 25 m fog tiles stay gone |
| `node source/ocean-check.mjs` | passed. Open-sea η unchanged |
| `node source/wgsl-gate.mjs` | STATIC OK, LOAD OK `playing:true`. Ready **4,845 ms**. Pipelines **4,815 ms**. Device-loss `attempts: 1`. SwiftShader |
| `node source/budget-gate.mjs` | passed, `status=warn`. `criticalGzip` **232.6 KiB** |

SwiftShader readback did not return a frame. Do not treat that as a look change.

*Consolidates verified git commit history and the WINDWARD ∞∞ evolution record (superseding any separate `EVOLUTION_LOG`).*

The 16-hex `buildId` printed by `source/build.mjs` is an FNV-1a fingerprint of the page bytes. It is not SHA-256. The page digest is the 64-hex SHA-256 of `index.html`.

## Unreleased — tropical foliage (thinner, less wax)

Not a visual sign-off. Stills are headless Chrome on SwiftShader, 360×131, `q=low`. Jordan's discrete GPU has not seen this page. This did not merge and did not push Pages. Open-sea η is unchanged. The underwater fog integral is unchanged (no 25 m `floor()` tiles).

### What changed
- `shade()` leaf path: specular multiplier `0.22` → `0.04`, F0 `0.016` → `0.007`, sky Fresnel `0.14` → `0.03`. Transmission is the rim and the back face (`0.16 + 0.84 * edge`) in chlorophyll green, not the old yellow body term (`0.62` of `vec3(0.72, 1.18, 0.32)`).
- Land leaves (`fsMesh` kind 2): softer midrib normals, less grey desaturation, chartreuse tips, no gloss. Edge and tip coverage is a hash of uv and the rest pose. Submerged leaves transmit more instead of `leaf *= 0.4`.
- Crown hulls (kind 3): still closed, no discard. Darker back-face and the side-wide yellow add are gone. Backlight only.
- Grass and shelf weed: blade-facing normals, brighter tropical greens, tip and margin coverage. Weed is thinner than land grass.
- Underwater kelp, lettuce, rockweed, seagrass, and sea moss (`fsUwVeg`): lower alpha, chlorophyll transmission instead of an amber coat, brighter olive and emerald albedos.
- Palm, crown, fern, broadleaf, moss, and vine greens lifted in `world-gen.js`. Leaflet tips are yellow-green rather than orange. `world-gen-check` vertex counts are unchanged. The color fingerprint moved; rocks, grass geometry, and the skiff did not.

### This run

Page SHA-256 `75b952a33b87bf245bb3d43fd25ef83241766d096e2e212bea02b45408084da6`. Build id `711f31ab54bb6271`. `criticalGzip` **232.1 KiB** (warn at 220, target 250, cap 1024). Caps were not raised.

| Gate | Result |
| --- | --- |
| `node source/build.mjs` | exit 0, id `711f31ab54bb6271` |
| `node source/wgsl-gate.mjs` | STATIC OK, LOAD OK `playing:true`. Ready about **5.2 s** |
| `node source/health-gate.mjs` | **20/20** |
| `node source/underwater-check.mjs` | passed. Fog tiles stay out. η check in `light-check` passed |
| `node source/ocean-check.mjs` | passed. Travel correlation **0.861** |

SwiftShader stills, 360×131, `q=low`, `?read`. One frame's readback took about four minutes. Mean absolute channel difference, and the same on pixels that were already green:

| View | Mean | Share above 8/255 | Green pixels |
| --- | --- | --- | --- |
| Palm beach | 5.47 | 19.0% | 10.31 |
| Headland trees | 3.71 | 11.7% | 4.04 |
| Reef | 6.93 | 32.4% | 13.26 |
| Wreck | 0.75 | 2.7% | 14.30 on the few stalks the threshold called green |

The wreck frame is mostly water column, so the page mean stays small. These are software frames, not a sign-off.

## Unreleased — mid-ground plates (2026-12-05)

Not a visual sign-off. This machine did not produce a page frame. Headless Chrome on SwiftShader reached `playing` on the live page, then sat on `copyTextureToBuffer` with `__stage=copy` and no `__png`. The before/after images are CPU shades of the shader formulas, 640×360. They are not a rendered page and not a Mac frame. Jordan's M1 Pro has not seen this page. This did not merge and did not push Pages.

The page that is live after the cobble and cell-pitch change is Origin `e5549f487e030d90fa2b0c553e0abf01086dd3ec`, Pages `76276c45d0c1964b326356c182d53f7f18903e79`, SHA-256 `04cb86add3e9b978e9992a557a2a53c2181eff6ad8cc5fb569e3a88fd00d494e`. That change removed the close-up 26 cm gravel. The mid-ground grid is a different lattice. `midN = n2(q * 0.28)` is a **3.6 m** axis-aligned value-noise cell, used as floor color, with no distance fade. Once the pebbles alias away, that cell is the flat light-blue rectangle. The same class of axis noise shades the far bed (`n2(xz * 0.55)`, **1.8 m**) and the raymarched bed (`n2(wp.xz * 0.35)`, **2.9 m**). The caustic net stayed rectangular because holding the cell at **0.48** did not bend the two sine grids. Underwater, deep cells past the camera cell were still the half-resolution mesh, about **7.4 m** on the high preset.

### What changed
- Below **3 m**, `midN` and the two macro samples mix in a rotated octave. At the surface they are the previous samples.
- Past **3.5 m**, `uwLensWeb` bends the sample. The cell stays **0.48**. The fade cell stays **0.38**. Filament power stays **1.42**. Ridge exponents stay **3.8** and **3.4**. God-ray gain stays **0.66**. Below **3.5 m** the bend is zero, so a shallow filament is the same sample.
- The far-bed normal and the raymarched grain are rotated off the world axes at the same frequency.
- A dive (`eyeY < -0.35`) draws the full terrain grid. Above water the coarse deep floor is unchanged. Open-sea η is unchanged.

### This run (2026-12-05, evening, America/New_York)

Page SHA-256 `5aa515d2f186a47f35b49ed6581d4252d6688f17a5cc17886505ef242d5c9d3b`. Build id `feb8f7e59a024214` (FNV-1a). `criticalGzip` **231.9 KiB**, **18.1 KiB** under the **250 KiB** target, under the **1024 KiB** cap. Caps were not raised. Status `warn`.

| Gate | Result |
| --- | --- |
| `node source/build.mjs` | exit 0, id `feb8f7e59a024214` |
| `node source/underwater-check.mjs` | passed. Shallow and 12 m bright-run p90 stay **0.70 m**. Bend and the 3.6 m mix are zero at 0.5 m and 2 m, and full by 12 m |
| `node source/stream-check.mjs` | passed. A dive draws no coarse deep cells. Above water the coarse floor returns |
| `node source/health-gate.mjs` | **20/20** |
| `node source/wgsl-gate.mjs` | STATIC OK, LOAD OK `playing:true`. Ready **5,258 ms**. Pipelines **5,202 ms**. Device-loss `attempts: 1` |
| `node source/budget-gate.mjs` | passed, `status=warn`. `pageGzip` **260.5 KiB**. `pageBrotli` **219.3 KiB** |

## Unreleased — deep-floor squares (2026-12-05)

Not a visual sign-off. The stills are headless Chrome on SwiftShader, a software renderer. Jordan's discrete GPU has not seen this page. This did not merge and did not push Pages.

The live page (Origin `44a0834`, Pages bytes SHA-256 `5ef5be46f1f68f8256529aef357d4ab793d156ff3455f4282c9aef495fdc6a4e`) still draws a grid of rounded squares on a close view of a 13 m floor. Freezing the caustic cell, which the previous ridge hold had left growing from **0.48** to **1.05** by 10 m, did not remove that grid: mean absolute luminance against the live still was **0.011**, and **3.4%** of pixels moved by more than 8/255. The grid that survives is the gravel. At that pose the apron is mostly cobbles (`gravelW` about **0.79**), the sand ripples have already faded, and `q * 3.8` is a **26 cm** voronoi tile with a dark gap and a domed normal. The same web was still a second problem: a 12 m cell that grows to **1.05** widens the bright run from **0.70 m** to **1.40 m** (p90 of `web > 0.65`), on the floor through `uwCaustic` and on the surface view through `uwGodRays`.

### What changed
- `uwLensWeb` cell pitch stays **0.48**. The fade pitch in `uwCaustic` stays **0.38**. Filament power stays **1.42**. God-ray gain stays **0.66**. Ridge exponents stay **3.8** and **3.4**.
- Cobble pitch is `mix(3.8, 9.5, smoothstep(4.0, 9.0, depth))`. Shallow aprons stay 26 cm. By 9 m the stone is a pebble.
- Deep silt grain is two crossed octaves instead of one `n2` at **1.45/m**. Rock cracks and shelf normals are warped off the world axes. Below **4 m** the flat-floor detail sample is crossed and tightened (`1.7` → `3.6`, `5.5` → `8.0`). Above **−4 m** that sample is the old one.

### This run (2026-12-05, afternoon, America/New_York)

Page SHA-256 `04cb86add3e9b978e9992a557a2a53c2181eff6ad8cc5fb569e3a88fd00d494e`. Build id `498fc39ee626c4ab` (FNV-1a). `criticalGzip` **231.6 KiB**, **18.4 KiB** under the **250 KiB** target, under the **1024 KiB** cap. Caps were not raised. Status `warn`.

| Gate | Result |
| --- | --- |
| `node source/build.mjs` | exit 0, id `498fc39ee626c4ab` |
| `node source/underwater-check.mjs` | passed. p90 bright run **0.70 m** at 0.5 m and at 12 m. The retired growth is **1.40 m** at 12 m |
| `node source/health-gate.mjs` | **20/20** |
| `node source/wgsl-gate.mjs` | STATIC OK, LOAD OK `playing:true`. Ready **5,375 ms**. Pipelines **5,347 ms**. Device-loss `attempts: 1` |
| `node source/budget-gate.mjs` | passed, `status=warn`. `pageGzip` **260.2 KiB**. `pageBrotli` **218.8 KiB** |

SwiftShader stills, 360×131, pose `cam=224,-10.8,132` pitch **−1.4** over a bed of **−13.0 m**, and the shallow control `cam=144,-1.15,-28` over a bed of **−2.2 m**. The close floor moved: mean absolute luminance **0.029**, **36.5%** of pixels by more than 8/255, and the description of that frame went from a grid of large rounded squares to a fine pebble texture. The shallow frame is still a field of bright caustic filaments (mean absolute luminance **0.036** against the live shallow still, because the cell no longer grows at 2 m either). The caustic debug of the same close pose moved by **0.164**. These are software frames.

## Unreleased — `cursor/stage14-integration-validation-dbd0` (2026-12-04, WINDWARD ∞∞ Stage 14 integration)

One bounded batch from Origin `main` `8ce2d4464bf5d8855a12acbb2b93fbb9e77f9313`. The page bytes are the Stage 13 page. No product change. Not an M1 Pro result and not a visual sign-off. Headless Chrome + SwiftShader is a software renderer. This run did not push Pages and did not merge.

### What this batch checked
The landed page. `index.html` SHA-256 `5ef5be46f1f68f8256529aef357d4ab793d156ff3455f4282c9aef495fdc6a4e` matches the live Pages hash this batch was started from. **750,447** bytes. Build id `289bbfdc4d949306` (FNV-1a). `node source/build.mjs` reproduced that file with no diff.

Locks that still hold, because the checks that watch them passed:
- `underwater.js` is in `CRITICAL_MODULES` with `delivery: 'inline'`. Health reports **20** critical modules and **6** deferred chunks.
- Caustic ridge exponents stay **3.8** and **3.4**. `underwater-check` passed (lens derivative, shared web, filament depth, Airy orbit).
- Phone look and move stay split. The left **38%** is the stick. A look sample returns no wish. `explore-check`: the stick adds **0 ms**; **160 px** turns **90.0°** (the previous touch scale turned **27.6°**). Time to 63% of a step at 60 Hz stays land **90.9 ms**, swim **166.7 ms**, fly **111.1 ms**.
- `security-gate` passed: no product crypto, no new runtime dependencies, no secret-shaped strings, one allowlisted external URL.
- The 3-tier budget is unchanged: warn **220** / target **250** / cap **1024** KiB. Status `warn`. Caps were not raised.
- `vsShore` / `vsBreaker` stay in the shader and stay uncompiled. Ocean travel correlation **0.861**, whitecap **1.60%**, shore RMSE **0.127 → 0**.

### This run (2026-12-04, night, America/New_York)

| Gate | Result |
| --- | --- |
| `node source/build.mjs` | exit 0, **3.5 s**, id unchanged, no diff |
| `node source/budget-gate.mjs` | passed, `status=warn`. `criticalGzip` **236,930** bytes (**231.4 KiB**). **19,070** bytes (**18.6 KiB**) under the **250 KiB** target and under the **1024 KiB** cap. `pageGzip` **266,287** bytes (**260.0 KiB**). `pageBrotli` **223,824** bytes (**218.6 KiB**). |
| `node source/health-gate.mjs` | **20/20** in **4.2 s**, including the thirteen Node `*-check.mjs` checks |
| `node source/wgsl-gate.mjs` | STATIC OK, LOAD OK `playing:true`. **17.3 s**. Pipelines **4,762 ms**, ready **4,788 ms**, heights **329 ms**, planting **843 ms**. Thermal `{n:10, cut:2, rise:2.3}`, device-loss `attempts: 1` |
| `node source/perf-bench.mjs --presets low,med,high --frames 20 --mode headless-read` | **3/3** in **21.6 s**. Renderer `google / swiftshader [SOFTWARE]`. Ready **5,209 / 5,154 / 5,349 ms**. CPU avg **1.52 / 1.16 / 1.16 ms** (p95 **4.2 / 2.9 / 2.4**). Draws **305.1 (303..308) / 370.4 (283..386) / 399.4 (396..405)**. Passes **11.5 (11..13)**. Dispatches **29 / 31 / 33**. Render pipelines **23 / 23 / 24**. Compute pipelines **21**. `extNet=0`, `errors=0`, systems **5/5**. GPU timestamp unresolved |
| `node source/view-check.mjs` | **8/8** in **1.2 s**. Geometry and waterline only. Reef eye **−4.52 m**, wreck eye **−12.3 m**. It does not draw a picture |

Heightfield and planting marks, milliseconds from script start (`low` / `med` / `high`): heights **252 / 393 / 593**, planting **802 / 971 / 1,301**. The planting mark is later on the same clock.

The med draw average includes one sample of **283** draws. The rest of that window reaches **386**. The page digest is the same as Stage 13, so this is the 20-frame window, and it was not chased.

Stage 11's one-at-a-time compile times were not re-run. On `high` the parallel list ends at `drops` **5,281 ms** (`ocean.pack` **5,229 ms**). Those times are completion from a shared start and include queue wait.

No still was captured. No frame was inspected.

### Not claimed
Visual quality, a listen test, a weather or hour picture soak, real-GPU frame time, and an Apple M1 Pro or discrete-GPU cold start. `?perf` was not run. The headless stall at `source/app.js:3994` is unchanged. The bench used `headless-read`.

## Unreleased — `cursor/stage13-integration-docs-5d0e` (2026-12-04, WINDWARD ∞∞ Stage 13 integration)

One bounded batch from Origin `main` `1cee349d52a54811fffb9c5b4f077e8b8863e50d`. Documentation and a fresh gate run. No product behavior change. Not an M1 Pro result and not a visual sign-off. Headless Chrome + SwiftShader is a software renderer.

### What was wrong
Several canonical docs still described the foundation page as current: build id `c9f5338ef236` called a SHA-256, `criticalGzip` **226.5 KiB**, health **9/9**, `app.js` **5,756** lines, and five visual PRs still "in flight." Stages 4–12, the caustic ridge hold, the phone stick, and the mesh/voice split were already on `main` and in this changelog. `WINDWARD_NOTES.md` still said the budget gate enforces a **200 KiB** critical cap.

### What this batch did
The current-state sections now follow this commit. Historical before/after tables stay labeled as those sessions. No regression check was added. The locks that already fail are still the ones that matter: `underwater.js` in the critical inline list, ridge exponents **3.8** and **3.4**, phone look returning no wish, `vsShore` / `vsBreaker` uncompiled, the security gate, and the 3-tier caps. `view-check` stays outside `health-gate` because that gate does not launch a browser.

`node source/build.mjs` reproduced `index.html` with no diff.

### This run (same VM, 2026-12-04 night America/New_York)
Page SHA-256 `5ef5be46f1f68f8256529aef357d4ab793d156ff3455f4282c9aef495fdc6a4e`, **750,447** bytes, build id `289bbfdc4d949306`. That digest is the live Pages hash this batch was started from. This run did not push Pages.

| Gate | Result |
| --- | --- |
| `node source/build.mjs` | exit 0, **3.4 s**, id unchanged |
| `node source/budget-gate.mjs` | passed, `status=warn`. `criticalGzip` **231.4 KiB** (236,930 bytes). Warn **220**, target **250**, cap **1024**. **18.6 KiB** under the target. `pageGzip` **260.0 KiB**, `pageBrotli` **218.6 KiB**. Caps were not raised. |
| `node source/health-gate.mjs` | **20/20** in **4.2 s**. Ocean travel correlation **0.861**. |
| `node source/wgsl-gate.mjs` | STATIC OK, LOAD OK `playing:true`. SwiftShader `[SOFTWARE]`. Pipelines **5,247 ms**, ready **5,275 ms**, heights **364 ms**, planting **975 ms**. Thermal `{n:10, cut:2, rise:2.3}`, device-loss `attempts: 1`. |
| `node source/perf-bench.mjs --presets low,med,high --frames 20 --mode headless-read` | **3/3** in **21.9 s**. Renderer `google / swiftshader [SOFTWARE]`. Ready **5,209 / 5,286 / 5,584 ms**. CPU avg **0.96 / 1.48 / 0.99 ms** (p95 **1.6 / 3.4 / 1.7**). Draws **304.3 / 379.8 / 398.1**. Passes **11.5**. Dispatches **29 / 31 / 33**. Render pipelines at sample end **23 / 23 / 24**. Compute pipelines **21**. `extNet=0`, `errors=0`. GPU timestamp unresolved. Not an M1 Pro number. |
| `node source/view-check.mjs` | **8/8** in **1.5 s**. Geometry and waterline only. It does not draw a picture. |

Stage 11's one-at-a-time compile times (terrain **1,464 ms**, water **1,432 ms**, sky **1,342 ms**) were not re-run. A parallel completion name on this bench still includes queue wait. On `high` the list ends at `ocean.pack` **5,511 ms**.

`criticalGzip` did not cross **250 KiB** or **1024 KiB**.

## Unreleased — `cursor/stage12-app-architecture-1dc5` (2026-12-04, WINDWARD ∞∞ Stage 12 architecture)

One bounded batch, two measured extractions, from Origin `main` `d835b20923c76d1532936641418af3c05086b3c1`. Not an M1 Pro result and not a visual sign-off. The load gate is headless Chrome + SwiftShader, a software renderer.

### What was wrong
- `source/app.js` was 6,005 lines. Plant meshes and the voice graph sat in the same file as the render loop, so a vegetation edit and a graphics edit conflicted, and neither had a targeted test.

### What changed
- `source/world-gen.js` (1,369 lines) is the plant meshes, the forest mask, `smooth01`, and the scatter. Twelve archetype hashes, four forest samples, and one near-palm draw match the pre-split fingerprint. Packed 43.1 KiB, standalone gzip 15.1 KiB.
- `source/audio.js` (409 lines) is the voice graph. A fake AudioContext sees 130 nodes and the same 30 stable filters. A clear noon sets the cicada bus to 0.032 and the bird amount to 0.5. Packed 15.5 KiB, standalone gzip 4.7 KiB.
- `app.js` is 4,236 lines (packed 132.8 KiB, standalone gzip 44.3 KiB). It still places plants, builds the sea mesh, and encodes the passes. The deferred-chunk scan now reads every packed source file, because `ww-deferred-score` is referenced from `audio.js`.
- No render graph. The pass list stays in `app.js`.

### What did not change
Open-sea η (travel correlation **0.861**), `vsShore` / `vsBreaker` (still uncompiled), the phone stick and look (`explore-check` unchanged), the caustic ridge hold, shoreline, reef, plant shadows, wreck viewpoints, `underwater.js` in the inline list, the security gate, and the 3-tier caps. The five air beds still ease the gain node, so those AudioParams stay at 0. Turning them onto the param would change the sound and was not done.

### Size and gates
- `criticalGzip` **231.532 → 231.377 KiB** (−159 bytes, build `289bbfdc4d949306`). Under the **250 KiB** target (**18.6 KiB** left) and the **1024 KiB** cap. Caps were not raised. `pageGzip` 260.0 KiB, `pageBrotli` 218.6 KiB. Warning tier remains (warn at 220 KiB).
- `node source/health-gate.mjs`: 20/20, including `world-gen-check` and `audio-graph-check`.
- `node source/wgsl-gate.mjs`: STATIC OK, LOAD OK `playing:true` on headless Chrome + SwiftShader (software renderer). Pipelines 5,226 ms, ready 5,252 ms. Heights 349 ms, planting 918 ms. Thermal `{n:10, cut:2, rise:2.3}`, device-loss recovery `attempts: 1`. Not an M1 Pro result. No still.
- `node source/build.mjs` is the only rebuild of `index.html`.

## Unreleased — `cursor/stage12-ux-controls-63f7` (2026-12-04, WINDWARD ∞∞ Stage 12 UX)

One bounded batch, two measured iterations, written from Origin `main` `7a0bd39` and rebased onto `e201702` so the caustic ridge hold stays. Not an M1 Pro result and not a visual sign-off. The load gate is headless Chrome + SwiftShader, a software renderer. The viewport numbers are a layout measurement, not a picture.

### What was wrong
- In first person, any phone touch both turned the view and walked forward (`touchN >= 1`). A second finger sprinted. You could not look without moving, and there was no dive control.
- Look used the mouse gain, 0.00215 rad/px, times 1.4. A 160 px swipe turned **27.6°**. The screen is the whole travel.
- On an 844×390 layout the bar buttons measured **31 px** tall.

### What changed
- The left 38% of the screen is a stick. The rest looks. A look sample returns no wish. A move sample returns no turn. The stick wish is that sample: **0 ms** of extra filtering. The dead zone is 18% of a 72 px radius. A full push sprints. A half stick stays half. Key plus stick is clamped to length 1.
- Keyboard walk and fly match the previous wish. Across the sampled yaws, pitches, and Space/Q combinations the max absolute difference is under **1e-9**.
- Down and Up sit in the bar only for a coarse pointer, and only while swimming or flying. They use the same dive rates: 1.6 m/s down, cap 6 m, 2.2 m/s up.
- Phone look: 160 px turns **90°**. The mouse gain is still 0.00215 rad/px.
- Place cards set `aria-current`. The Places button sets `aria-expanded`.
- `prefers-reduced-motion` holds the opening camera and sets the hint transition to `none`.

### Latency
The only lag is the approach the walker already used. Time to 63% of a step at 60 Hz:
- land, accel 11: **90.9 ms**, frame 6
- swim, accel 6: **166.7 ms**, frame 10
- fly, accel 9: **111.1 ms**, frame 7

### Viewport
Headless Chrome, shipped `source/ui.css`, not a rendered island:
- 390×844, coarse pointer: Walk **44×53 px**, bar 56 px, move lane 148 px, free height above the bar 788 px
- 844×390, coarse pointer: Walk **44×59 px**, bar 58 px, free height 332 px
- 1280×800, fine pointer: Walk **31×55 px**
- 240 px wide is under the 96 px move lane and is not a supported width

The first landscape pass was 31 px. The 44 px rule then depended on a coarse pointer, and that pass had not applied one. `max-height: 500px` covers the short layout. The second pass measured 44 px.

### What did not change
Open-sea η (travel correlation **0.861**), `vsShore` / `vsBreaker` (still uncompiled), shoreline, reef, plant shadows, wreck viewpoints, deferred pipelines, the security gate, `underwater.js` in the inline list, and the 3-tier caps.

### Size and gates
- `criticalGzip` **229.781 → 231.5 KiB** (rebuilt on `e201702`, build `467343f622fc6904`). Under the **250 KiB** target (**18.5 KiB** left) and the **1024 KiB** cap. Caps were not raised. `pageGzip` 260.2 KiB, `pageBrotli` 219.0 KiB. Warning tier remains (warn at 220 KiB). `explore.js` standalone gzip **1.0 KiB**.
- `node source/health-gate.mjs`: 18/18, including `explore-check` and `ocean-check`.
- `node source/wgsl-gate.mjs`: STATIC OK, LOAD OK `playing:true` on headless Chrome + SwiftShader (software renderer). Pipelines 4,936 ms, ready 4,969 ms. Heights 349 ms, planting 859 ms. Thermal `{n:10, cut:2, rise:2.3}`, device-loss recovery `attempts: 1`. Not an M1 Pro result. No still: a software frame would not show the thumb.
- `node source/build.mjs` is the only rebuild of `index.html`.

## Unreleased — `cursor/fix-underwater-checked-boxes-f963` (2026-12-04)

White checked boxes on a deep dive. From Origin `main` `7a0bd39`. Headless Chrome + SwiftShader is a software renderer. Not an M1 Pro result and not a visual sign-off.

### What was wrong
- `uwLensWeb` is the filament field shared by the floor caustic (`uwCaustic`) and the underwater view of the surface (`uwGodRays`).
- The ridge exponent fell from 3.8 / 3.4 to 1.9 / 1.7 by 11 m. That widened each sine ridge until the lattice cells filled into plates. `cell` was already enlarging the network with depth; the exponent collapse is what filled it.
- CPU mirror on a 0.6 m grid, share of samples with web above 0.65: shallow **32.9%**, 12 m with the retired exponent **59.1%**, 12 m with the exponent held **33.3%**.

### What changed
- The ridge exponents stay **3.8** and **3.4**. Depth still enlarges the cells through `cell`. The god-ray gain stays **0.66**, so a shallow dive does not get brighter to buy back the light the plates were adding.
- On the check's shaft grid the unscaled mean ratio is **0.808** (the filled web sat at **0.657**). Beam-mean ratio after the smoothstep is **0.753**. Correlation of the shafts with the web stays at least **0.749**.
- Open-sea height, the shoreline solver, the Snell window, `underwater.js` in the inline list, the security gate, and the 3-tier caps are unchanged.

### Size and gates
- `criticalGzip` **229.800 → 229.781 KiB** (−18 bytes, build `0cb482ddb9355e35`). Under the **250 KiB** target (**20.2 KiB** left) and the **1024 KiB** cap. Caps were not raised. `pageGzip` 258.3 KiB, `pageBrotli` 217.2 KiB. Warning tier remains (warn at 220 KiB). `underwater.js` standalone gzip **−16 B**.
- `node source/health-gate.mjs`: 17/17, including `underwater-check`.
- `node source/wgsl-gate.mjs`: STATIC OK, LOAD OK `playing:true` on headless Chrome + SwiftShader (software renderer). Pipelines 5,042 ms, ready 5,074 ms. Thermal `{n:10, cut:2, rise:2.3}`, device-loss recovery `attempts: 1`.
- `node source/build.mjs` is the only rebuild of `index.html`.
- SwiftShader stills, same pose, `?shot=1&q=low&at=220,40,15,40,-12&read&rf=8`, 460×196. Mean absolute difference **5.41** levels; **17.6%** of pixels differ by more than 8. Floor luminance above 210: **4.97% → 4.55%**. Readback took about three minutes and stalled once at the copy. This is a grazing look up through the surface on a software renderer, not a sign-off.
## Unreleased — `cursor/stage-11-perf-scale-84c8` (2026-12-04, WINDWARD ∞∞ Stage 11 performance scalability)

One bounded batch from Origin `main` `0c93deb`. Headless Chrome + SwiftShader (software WebGPU). Not an M1 Pro result and not a visual sign-off. `?dyn=0` stays on for the bench, so these frame counts are the full preset.

### What the bench showed
- Parallel boot on `high` is still the wait: ready **5,290 → 5,239 ms** (same command, software renderer). World build is finished at shore **1,620 ms**. The rest is pipeline compile.
- Completion times from a shared start bunch at the end (`ocean.pack` 5,117 ms). That number is queue wait. It is not the cost of the pack shader.
- One-at-a-time compile on `high` (`?pipes=serial`, not the shipped boot): `terrain` **1,464 ms**, `water` **1,432 ms**, `sky` **1,342 ms**, `fluidShade` **721 ms**, `mesh` **518 ms**. `ocean.pack` is **16 ms**. The 22 boot pipelines sum to **7,695 ms** and ready was **7,817 ms**. Parallel ready stays ~5.2 s, so the shipped path still overlaps them. Serial is slower and is not how the page boots.
- Steady frame, software, full preset: CPU about **0.9–1.6 ms**. Of that, sim **0.34 / 0.68 / 0.46 ms** and encode **0.27 / 0.57 / 0.21 ms** (`low` / `med` / `high`). Cull **0 ms** while the camera is still. Draws **299.6 / 380.8 / 398.1** (was 304.4 / 381.5 / 398.6). Passes **11.5**, dispatches **29 / 31 / 33**. GPU timestamp still unresolved.

### What changed
- `wwScaleStep` (`source/scale.js`) is the resolution and pass-pace decision. It starts at scale 1 and pace 0. A slow second sheds a pass, then pixels, and never both in the same second. A pixel cut that does not lift a rate already at 30 is undone and locked. The old loop started at pace 1, so clouds updated every other frame before any second was measured. Thresholds are unchanged and were not measured on a discrete GPU. `source/scale-check.mjs` locks the policy.
- Each boot pipeline records its own milliseconds on `window.__perf`. `node source/perf-bench.mjs --pipes serial` compiles them one at a time. The default bench stays parallel.
- Open-sea η, `vsShore` / `vsBreaker`, shoreline, reef, plant shadows, wreck viewpoints, deferred pipelines, the security gate, `underwater.js` in the inline list, and the 3-tier caps are unchanged.

### Size and gates
- `criticalGzip` **229.331 → 229.800 KiB** (+480 bytes, build `6d1a71296fc48125`). Under the **250 KiB** target (**20.2 KiB** left) and the **1024 KiB** cap. Caps were not raised. `pageGzip` 258.3 KiB, `pageBrotli` 217.3 KiB. Warning tier remains (warn at 220 KiB). `scale.js` standalone gzip **0.5 KiB**.
- `node source/health-gate.mjs`: 17/17, including `scale-check` and `ocean-check` (travel correlation **0.861**, whitecap 1.60%, shore RMSE 0.127 → 0).
- `node source/wgsl-gate.mjs`: STATIC OK, LOAD OK `playing:true` on headless Chrome + SwiftShader (software renderer). Pipelines 5,248 ms, ready 5,295 ms. Thermal `{n:10, cut:2, rise:2.3}`, device-loss recovery `attempts: 1`. Not an M1 Pro result. No still: the change is the scaler and the timers, and a frame would not show them.
- `node source/build.mjs` is the only rebuild of `index.html`.

## Unreleased — `cursor/stage10-weather-audio-5536` (2026-12-04, WINDWARD ∞∞ Stage 10 weather and audio)

One bounded batch, two measured iterations, from Origin `main` `38e1387`. Levels are in `source/audio-mix-check.mjs`. Not a listen test, not a discrete-GPU result, and not a visual sign-off. SwiftShader is the software renderer on the gate load.

### What was wrong
- The picture scales the Gerstner and the FFT amplitude by `env.sea`. The ocean beds did not. On the opening beach the retired swell is **0.2355** at the clear trade and **0.2355** in a thunderstorm.
- Daytime `env.sea` settles at **1.037** in clear weather (cover 0.08, wind 4.5 m/s, gustiness 0.35, water amp 1.05) and **3.408** in the thunderstorm row. The cascades stay baked at wind `[7.5, 1.2]`, so the live response is that amplitude, not a new spectrum.
- Rain beds ignored the canopy. Open rain was **0.085** and leaf patter **0.075** both on the beach and under the trees.

### What changed
- `wwAudioMix` reads `env.sea`, `env.v[1]`, and the local gust, then shore, canopy, and underwater. The frame loop and the rain beds use it.
- Heard swell is `(sea / 1.037) ^ 0.42`, clamped to 0.65–2.6. Storm swell is **0.3518** (**1.494×** clear). Gusts (sea **1.621**) reach **0.2841**. After rain (sea **0.952**) falls to **0.2272**. Clear-trade ocean, wind, and insect gains match the retired formulas on a 27-point grid.
- Rain on open water multiplies the hiss by **2.15** at the beach (**0.0322 → 0.0692**). The open rain bed stays **0.085** there. Under a full canopy the open rain is **0.0238** (**0.280×**) and the leaf patter is **0.0750** (**3.571×** the beach). Underwater keeps the retired 0.15 muffler. Wood above 1 clamps to the canopy so the gain cannot go negative.
- Open-sea η, `vsShore` / `vsBreaker`, reef, plant shadows, wreck viewpoints, deferred pipelines, the security gate, `underwater.js` in the inline list, and the 3-tier caps are unchanged. The score still does not read weather.

### Size and gates
- `criticalGzip` **228.821 → 229.331 KiB** (+522 bytes, build `be44567a70fc4b52`). Under the **250 KiB** target (**20.7 KiB** left) and the **1024 KiB** cap. Caps were not raised. `pageGzip` 257.9 KiB, `pageBrotli` 216.8 KiB. Warning tier remains (warn at 220 KiB). `audio-mix.js` standalone gzip **0.8 KiB**.
- `node source/health-gate.mjs`: 16/16, including `audio-mix-check` and `ocean-check` (travel correlation **0.861**, whitecap 1.60%, shore RMSE 0.127 → 0). `vsShore` and `vsBreaker` stay uncompiled. `underwater.js` stays inline.
- `node source/wgsl-gate.mjs`: STATIC OK, LOAD OK `playing:true` on headless Chrome + SwiftShader (software renderer). Pipelines 5206 ms, ready 5237 ms. Thermal `{n:10, cut:2, rise:2.3}`, device-loss recovery `attempts: 1`. Not an M1 Pro result. No still: the change is gain levels, and a frame would not show them.
- `node source/build.mjs` is the only rebuild of `index.html`.

## Unreleased — `cursor/stage9-underwater-ecc9` (2026-12-04, WINDWARD ∞∞ Stage 9 underwater polish)

One bounded batch from Origin `main` `94218fd`. CPU mirror in `source/underwater-check.mjs`. Not a discrete-GPU result and not a visual sign-off. SwiftShader is the software renderer on the gate load; it is not a picture.

### What was wrong
- `uwWaveFocus` finite-differenced capillary slope against the unrefracted tap while the offset samples sat at the refracted point. On a 0.22-slope 4.5 m wave the Laplacian RMSE was **0.0808** at 4 m and **0.1076** at 8 m. Centering the difference drops that to the forward-difference truncation, **0.0321** and **0.0469**.
- God-ray curtains used their own sine mix. Pearson correlation with the caustic web was about **0** (max |r| **0.02**). The header already called the web shared.
- The lateral shift used **0.26**. `sunUnder` uses **0.75**, so the matching factor is **1 − 3/4 = 0.25**. At 4 m on that capillary field the difference is **0.36 cm** mean, **0.47 cm** max.
- Vegetation orbit decay used **0.24** and **0.055**. Airy k = 2π/λ is **0.2244** (28 m) and **0.03491** (180 m). At 20 m the swell orbit was **0.669×** the Airy amplitude.

### What changed
- The capillary derivative and the packed curvature both read the refracted tap (`gC0`).
- `uwGodRays` calls `uwLensWeb`, the same filament field as the caustics. `pow(web, 1.75)` keeps the old shaft curve. **0.66** puts the unscaled shaft mean back on the retired mix (check-grid ratio **0.657**). Beam-mean ratio after the smoothstep is **1.055**. Correlation with the web is **0.757** minimum; the retired mix stays at max |r| **0.014**. The march adds the swell tap the web needs for that refraction offset; the derivative stays on the caustic path.
- Orbit decay is `exp(-depth * 0.2244)` and `exp(-depth * 0.03491)`. The extra lagoon oscillation (`0.14`) is unchanged. Open-sea η, `vsShore` / `vsBreaker`, and the Snell window are unchanged.

### Size and gates
- `criticalGzip` **228.786 → 228.821 KiB** (+36 bytes, build `3ba02b01752ce808`). Under the **250 KiB** target and the **1024 KiB** cap. Caps were not raised. `pageGzip` 257.4 KiB, `pageBrotli` 216.4 KiB. Warning tier remains (warn at 220 KiB).
- `node source/health-gate.mjs`: 15/15, including `underwater-check` and `ocean-check` (travel correlation **0.861**). `vsShore` and `vsBreaker` stay uncompiled. `underwater.js` stays inline.
- `node source/wgsl-gate.mjs`: STATIC OK, LOAD OK `playing:true` on headless Chrome + SwiftShader (software renderer). Pipelines 5876 ms, ready 5905 ms. Thermal `{n:10, cut:2, rise:2.3}`, device-loss recovery `attempts: 1`. Not an M1 Pro result.
- `node source/build.mjs` is the only rebuild of `index.html`.

### Not claimed
A before/after still of viewpoint 6 (reef, eye at y = −4.52 m) reached `playing` and started the readback copy on SwiftShader, at 691×326. `window.__png` never arrived within 150 seconds on either the baseline or this build. Stills failed. No Apple M1 Pro number. No visual sign-off. The numbers above are the implementer's CPU mirror, not an independent review.

## Unreleased — `cursor/stage8-wildlife-ecosystem-126c` (2026-12-04, WINDWARD ∞∞ Stage 8 living wildlife)

One bounded batch from `origin/main` `a448855`. Counts are in `source/wildlife-check.mjs`. Not a discrete-GPU result and not a visual sign-off. SwiftShader is a software renderer here.

### What changed
- Shared distance bands in `source/wildlife-core.js`: `wwSimBand`, `wwSimScale` (the fish 3-frame stride), `wwFlockStep` (the bird neighbour loop, with a centre-only skip), and `wwWeatherDrop`.
- Flocking birds keep a per-frame state machine so the shared random stream does not shift. Inside `simNear` they still scan neighbours. Between `simNear` and `simMid` they keep the flock-centre pull and skip the scan. Frigates past `simMid` are carried by the flock displacement. Species distances are on the rows: frigate 72/140, pelican 56/110, tern 36/84, swallow 26/58.
- A shower (`env.v[1] = 1`) lowers coastal flock altitude by **6.87 m** and frigates by **1.39 m** on the same first frame. The dry gust clamp (band ≤ 0.28 above 8 m/s, sea habitat excluded) is unchanged. Drizzle (rain 0.3) does not perch insects. A shower sends dragonflies to a perch, butterflies to a flower inside 1.1 m, and bees inside 0.8 m. Moths stay up.
- `source/fish.js` now classifies schools with `wwSimBand` / `wwSimScale`, culls with `wwInFrustum`, packs draws with `wwBuildDraws`, and wraps yaw with `wwWrapAngle`. The fish force integrator stays in `fish.js`. It is not arrival steering. Checked against the old ternary, stride, frustum, and draw loop: **0 mismatches** (200 band samples, 1,080 scale samples, 400 frustum points, 30 draw trials). Band-1 stride is **120 steps / 240 skips** over 30 frames × 12 ids.

### Counts
- Synthetic flock, 24 birds at 8 m spacing, near 72 m, mid 140 m: **9 full / 9 centre-only / 6 carry**. Neighbour-loop iterations **216 of 576**.
- `BirdLife` for 180 frames with the camera among the flocks: **3,840** full scans, **5,714** centre-only steps, **0** carries (those frigates stayed inside 140 m). Pair iterations **60,636** of a potential **187,592** (**126,956** skipped, 67.6%). A separate probe places one frigate 160 m from the camera: it is carried, stays finite, and moves with the flock.
- `wwFlockStep` matches the previous bird loop on a 6-bird step (velocity delta < 1e-9).

### Size and gates
- `criticalGzip` **228.8 KiB** (build `d2db148355263ca8`), up **1.0 KiB** from Stage 7's 227.8 KiB. Under the **250 KiB** target (**21.2 KiB** left) and the **1024 KiB** cap. Caps were not raised. `pageGzip` 257.3 KiB, `pageBrotli` 216.3 KiB. Warning tier remains (warn at 220 KiB). `wildlife-core.js` standalone gzip **0.9 → 1.5 KiB**. `fish.js` packed **60.0 → 59.8 KiB**.
- `node source/health-gate.mjs`: 14/14. `ocean-check` travel correlation **0.861**. `vsShore` and `vsBreaker` stay uncompiled. `underwater.js` stays in the inline module list.
- `node source/wgsl-gate.mjs`: STATIC OK, LOAD OK `playing:true` on headless Chrome + SwiftShader (software renderer). Page marks: heights 370 ms, planting 910 ms, pipelines 5335 ms, frame1 5340 ms, ready 5363 ms. Not an M1 Pro result.
- `node source/build.mjs` is the only rebuild of `index.html`.
- A headless SwiftShader screenshot reached `playing` and wrote a 32 KB frame. The picture is a flat blue field with the Palm Beach chrome. It does not show flocks, insects, or fish, and it is not a before/after. The counts above are the measurement.

## Unreleased — `cursor/terrain-veg-zones-519f` (2026-12-04, WINDWARD ∞∞ Stage 7 terrain and vegetation)

One bounded batch, one measured iteration, from `origin/main` `0fe3aa4`. CPU check in `source/terrain-zone-check.mjs`. Not a discrete-GPU result and not a visual sign-off. SwiftShader is a software renderer here.

### What was wrong
- Dry-beach height used one sine in world x (`sin(x * 0.22 + …) * 0.06`). On the east beach run at z = −68 that signal's autocorrelation at a 29 m lag was **0.900**.
- The windward gate skipped that sine on **32%** of the west-beach samples, so the shore you land on was the smooth band.
- Forest habitat called any slope above **0.22** a ridge. On an 8 m sample of forest cells, that rule put pandanus and frangipani on **0.550** of the forest. Nearest neighbours shared a form **0.345** of the time.

### What changed
- `beachDetail` follows the shore (three alongshore scales, a berm, a rill) and stays inside **±6 cm**. It is not applied at H ≤ 0.25 or H ≥ 2.2, so the waterline, the open sea, the wreck hollows, and the high ground stay on the `0fe3aa4` heights (max abs difference **4.5×10⁻¹⁰**, the rounding of the stored samples). On that same east run the new detail's 29 m autocorrelation is **−0.339**. The height change there is **0.041 m** rms, **0.078 m** peak. West-beach samples now carry a mean absolute detail of **0.020 m** (peak **0.059 m**).
- Interior forest is rain, kapok, breadfruit, and fig. Pandanus and frangipani stay on the coast (**49/49** coastal cells). Inland beach species: **0 of 458**. Steep ground above 8 m takes emergents. The species pick is a deterministic hash, and a tree within 12 m of another takes a different form. Nearest-neighbour same-form rate is **0.024**. One discarded `rnd()` keeps the scatter stream aligned, so rocks and grass below the trees do not reshuffle.
- Open-sea η is untouched (`ocean-check` still reports travel correlation **0.861**). `vsShore` and `vsBreaker` stay uncompiled. `underwater.js` stays in the inline module list.

### Size and gates
- `criticalGzip` **227.8 KiB** (build `a4e9866b2404025e`), under the **250 KiB** target and the **1024 KiB** cap. Caps were not raised. `pageGzip` 256.5 KiB, `pageBrotli` 215.6 KiB. Warning tier remains (warn at 220 KiB).
- `node source/health-gate.mjs`: 14/14.
- `node source/wgsl-gate.mjs`: STATIC OK, LOAD OK `playing:true` on headless Chrome + SwiftShader (software renderer). Page marks: heights 349 ms, planting 970 ms, pipelines 6524 ms, frame1 6531 ms, ready 6556 ms. Not an M1 Pro result.
- `node source/build.mjs` is the only rebuild of `index.html`.
- A headless SwiftShader screenshot reached `playing` and wrote a frame, but the picture is a flat blue field with the dock chrome. It is not a view of the beach or the forest, and it is not a before/after. The CPU numbers above are the measurement.

## Unreleased — `cursor/stage6-lighting-e260` (2026-12-04, WINDWARD ∞∞ Stage 6 lighting)

One bounded batch from `origin/main` `5777e9c`. The underwater ceiling is checked in `source/light-check.mjs`. Two other measurements were not shipped. Not a discrete-GPU result and not a visual sign-off. SwiftShader is a software renderer here; no stills were read.

### Underwater window
- From below the surface, `dot(I, -N)` is ≤ 0, and `sat` of that is 0. The window weight was **0** at every upward angle, including straight up, where transmission should be **98.0%**. Past 48.6° from vertical the water should mirror.
- The exit path now uses `dot(I, N)` and the unpolarized dielectric Fresnel for n = 1.333. Transmission at cosines 1.00, 0.95, 0.85, and 0.75 is above **0.90** (zenith **98.0%**). At 0.70, still inside the 48.6° window, it is **0.837**. At the critical cosine and beyond, reflectance is **1**. A 30° internal ray leaves at `asin(n sin i)`. `skyColor` already draws the solar disc, so this path does not add a second one.
- The downward branch (the waterline cross, still `1.769` and the `0.7` Fresnel hack) is unchanged.

### Measured and left
- Open-sea `waterFresnel` at ndv 0.20 is **0.334**. The exact air-to-water value is **0.298**. Shipping that would retune the horizon mirror. The `0.82` darkening is already faded on that band; at nadir it only moves reflectance from **0.0164** to **0.0204**.
- `sunUnder`'s `0.75` is within **0.016°** of `1/1.333` down to sun cosine 0.08.

### What did not change
- Open-sea η, the shore waveform lock, `vsShore` / `vsBreaker` (still uncompiled), reef, plant shadows, wreck viewpoints, deferred pipelines, the security gate, `underwater.js` in `CRITICAL_MODULES`, and the 3-tier budget. No render graph rewrite.

### Size and gates
- `node source/build.mjs` is the only rebuild of `index.html`. Critical gzip **227.0 → 227.1 KiB** (build `95dcca387cdb0e61`), under the 250 KiB target and the 1024 KiB cap. Page gzip 255.8 KiB, page brotli 215.0 KiB. The warn at 220 KiB was already in effect. Caps were not raised.
- `node source/health-gate.mjs`: 13/13, including `light-check` and `ocean-check` (travel correlation 0.861, whitecap 1.60%, shore RMSE 0).
- `node source/wgsl-gate.mjs`: STATIC OK, LOAD OK `playing: true`, thermal `{n:10, cut:2, rise:2.3}`, recovered `attempts: 1`. Headless Chrome + SwiftShader (software renderer). Pipelines 5130 ms, ready 5157 ms. No pixel readback. Not an M1 Pro number.

## Unreleased — `cursor/stage5-atmosphere-6b53` (2026-12-04, WINDWARD ∞∞ Stage 5 atmosphere)

One bounded batch from `origin/main` `f164566`. Two shader changes, both checked against a fine integral in `source/sky-check.mjs`. A third measurement (wider empty-space steps in the volume march) raised the integral error and was not shipped. Not a discrete-GPU result and not a visual sign-off.

### Rayleigh
- The 16-step view march was already within 2.3% luminance of a 128-step march, so it was left alone.
- The day-side Chapman approximation is short on a long path. Blue transmittance against an 8000-step integral of `exp(-h/8 km)` was **79% high** at sun cosine 0.08 and **3.3% high** at the framed afternoon cosine 0.507. Overhead was already 0.9%.
- `chapScale` multiplies the Rayleigh column only, in `sunDepth` and in `envSunT`. Mie stays bare. The fit is `1 + (1-c)² · (0.16 + 0.13·(1-c))`, faded out from cosine 0.02 to −0.015 so the twilight branch is unchanged. The same angles are now **3.7%** and **0.5%**. The framed ground colour stays `[1.98, 1.82, 1.51]`.

### Cloud self-shadow
- The light march took a fixed growing chain (about 0.69 km at four taps) and left a low sun's slant path. On a smooth slab at cosine 0.22, a base sample kept **25%** of a 200-step column.
- `lightColumn` spreads that same tap count from the sample to the layer top, shared by the panorama bake and the volume pass, and stops at 3.2 km. Four taps stay within **1.72%** of the 200-step integral. The low-sun base is **102%** of it. The framed mid-cloud column moves **1.53%**.
- Wider empty strides in the view march (1.65× → 3.2×) cut evaluations and raised the integral error from 4.7% to 8.8%. Not shipped.

### What did not change
- Open-sea η, the shore waveform lock, `vsShore` / `vsBreaker` (still uncompiled), reef, plant shadows, wreck viewpoints, deferred pipelines, the security gate, `underwater.js` in `CRITICAL_MODULES`, and the 3-tier budget. No render graph rewrite.

### Size and gates
- `node source/build.mjs` is the only rebuild of `index.html`. Critical gzip **226.8 → 227.0 KiB** (build `4ce33908a0e3dd22`), under the 250 KiB target and the 1024 KiB cap. Page gzip 255.6 KiB, page brotli 215.0 KiB. Caps were not raised.
- `node source/health-gate.mjs`: 12/12, including `sky-check` and `ocean-check`.
- `node source/wgsl-gate.mjs`: STATIC OK, LOAD OK `playing: true`, thermal hook, device-loss recovery (`attempts: 1`). Headless Chrome + SwiftShader. No pixel readback.
- SwiftShader stills were not taken. On this VM the headless present drops the device, and the offscreen read does not resolve. No Apple M1 Pro number.

## Unreleased — `cursor/ocean-sim-stage4-9ca8` (2026-12-04, WINDWARD ∞∞ Stage 4 ocean simulation)

One bounded batch, three measured iterations, from `origin/main` `0b8879a`. CPU mirror in `source/ocean-check.mjs`. Not a discrete-GPU result and not a visual sign-off.

### What was wrong
- The FFT evolve added the conjugate partner on top of an h0 that was already conjugate-symmetric, so each component was `2 h0 cos(ωt)`: a standing wave. Swell height RMS breathed **0.480 → 0.253** by t = 4 s. At 1.6 s the best spatial correlation was **0.38**, and the unshifted field was anti-correlated (**−0.816**).
- The 180 m cascade's Jacobian bottoms near **0.76**, so the old whitecap test (`smoothstep(0.76, 0.14, J)`) covered **~0%** of that cascade. The fragment ramp (`0.28..0.88`) also rejected a crest fold of ~0.34.
- `openWaveAt` (the FLIP driver) was an unskewed Stokes wave. `islandShoreWave` (the mesh) uses skew `0.54` and Stokes `0.28 + 0.18 * shoal`. Over sDist 4–18 m the height RMSE was **0.127 m** (max **0.360 m**).

### What changed
- Traveling phase: `+k` and `-k` advance with opposite phase. The t = 0 open-sea height field is unchanged (**max abs diff 0**). Swell RMS stays **0.480**. Downwind correlation at 1.6 s is **0.861** at lag 9. Imag/real of the field is **4e-8**. Open-sea η was not retuned to hide the shore, and `sDist >= 26` is still outside the shore wave.
- Whitecaps are a derived fold on swell crests taller than about 1 m (`smoothstep(0.82, 1.25, h)`), **1.60%** of swell texels, correlation with height **0.348**, trough share **0**. Short cascades still use the Jacobian test. The fragment ramp is `0.15..0.62` (response **0.358** at fold 0.34, **0** at 0.05). Height and horizontal displacement are not written by the fold.
- The FLIP free-surface driver uses the mesh skew and Stokes pair. Spectral `fft.y * 0.24` stays an add after the phase, so it does not slide the crest. Shore waveform RMSE against the mesh formula is **0** (the old disagreement remains in the check as the legacy reference).
- `vsShore` and `vsBreaker` stay in the shader and stay **uncompiled**. Nothing draws those meshes. The surf is still the FFT sheet plus the shore solver.
- SwiftShader stills were not captured. Headless present drops the device, and the offscreen `?read` copy does not resolve on this software renderer within 3 minutes. No Apple M1 Pro number.

### Size and gates
- `criticalGzip` **226.8 KiB** (build `c8a3d2c3ced07526`), under the **250 KiB** target and the **1024 KiB** cap. Caps were not raised. `pageGzip` 255.5 KiB, `pageBrotli` 214.8 KiB.
- `node source/health-gate.mjs`: 11/11, including `ocean-check`.
- `node source/wgsl-gate.mjs`: STATIC OK, LOAD OK `playing:true` (thermal hook and device-loss recovery included). That load is the gate's software-rendered smoke, not a picture and not an M1 Pro result.
- `node source/build.mjs` is the only rebuild of `index.html`.

## Unreleased — `cursor/defer-unused-pipelines-00c5` (2026-12-04, WINDWARD ∞∞ pipeline deferral)

### Performance
- First-frame WebGPU pipelines are the ones the opening picture draws: sea, sky, clouds, land, plants, grass, shadows, air, and the spray sheet (`fsDrops`, shared with rain and motes).
- Lightning, birds, fish (deep-sea uses this pipeline), underwater plants, insects, and the touch-ripple sim compile on first use. The shader and the draw are unchanged; the draw waits until that pipeline exists.
- `vsShore` and `vsBreaker` are not compiled. Nothing binds those meshes. The surf remains the FFT sheet plus the shore solver.
- Paired headless Chrome + SwiftShader `[SOFTWARE]` (`node source/perf-bench.mjs --mode headless-read --presets low,med,high --frames 20`), same VM: ready **8,079 / 7,605 / 7,894 ms → 5,333 / 5,299 / 5,386 ms**. Render pipelines at sample end **31 → 23 / 23 / 25**. Compute pipelines stayed **21**. Not an M1 Pro result and not a visual sign-off.
- Critical gzip **226.5 → 226.8 KiB** on the committed page, under the 250 KiB target and the 1024 KiB cap. Caps were not raised.
- `node source/wgsl-gate.mjs`: STATIC OK and LOAD OK with `playing: true`, thermal hook, and device-loss recovery (`attempts: 1`).

## Unreleased — `cursor/size-budget-architecture-fcd4` (2026-12-04, WINDWARD ∞∞ Cycles 1–2 Foundation)

### Engineering & Architecture
- **Upgraded Deterministic Build Pipeline (`source/build.mjs`):**
  - Replaced flat file lists with a structured module manifest (`CRITICAL_MODULES`, `DEFERRED_MODULES`, `ALL_JS_FILES`) classifying every module by architectural tier (`critical` / `secondary` / `optional`), delivery (`inline` / `deferred`), and subsystem role.
  - Exported `buildPage({ dev, skipCompression })` as the single source of truth shared by `wgsl-gate.mjs` and `health-gate.mjs` (closing a coverage gap where `wgsl-gate.mjs` previously omitted `deep-sea.js`, `places-data.js`, and `ancient-wreck.js`).
  - Added rich build diagnostics: raw/gzip/brotli totals, embedded WGSL byte share (`182.1 KiB`, 32.0% of critical JS), CSS/shell overhead, per-module breakdown sorted by gzip, automatic delta comparison vs `source/.build-last.json`, large-addition alerts (`>= 10 KiB` packed / `>= 3 KiB` gzip / `>= 5 KiB` `criticalGzip`), `--check-repro`, `--json`, `--quiet`, and `--no-save`.
  - **Fixed O(N²) V8 ConsString flattening bug in `packCode()`:** Buffered emitted characters in an array with tracked `last` char instead of calling `out[out.length - 1]` on a growing concatenated string, speeding up `packCode()` by **~94×** (14,132 ms → ~150 ms), total `node source/build.mjs` by **5.9×** (17.2 s → 2.9 s), and `node source/health-gate.mjs` by **12.5×** (31.2 s → 2.5 s) with **byte-for-byte identical output (`sha256:1d29601ec920`)**.
- **Flexible 3-Tier Size-Budget Policy (`source/budget-caps.mjs`, `source/budget-gate.mjs`):**
  - Implemented dual-locked `WARNINGS_KIB` (`220 / 350 / 305 KiB`), `TARGETS_KIB` (`250 / 400 / 350 KiB` — deliberate +25% critical allowance over the legacy 200 KiB cap), and preserved founder `CEILINGS_KIB` (`1024 KiB`, `8b77514`).
  - Fixed `--json` mode to emit clean parseable JSON on stdout and exported `measureHtml(htmlBuf)` for reuse across gates.
- **Shared Wildlife Core (`source/wildlife-core.js`, `source/wildlife-check.mjs`, `source/birds.js`, `source/insects.js`):**
  - Extracted zero-allocation shared helpers (`wwWrapAngle` O(1) NaN/Infinity-safe, `wwSteer3D`, `wwInFrustum`, `wwBuildDraws`, `wwRegisterSpecies`).
  - Adopted in `source/birds.js` and `source/insects.js` (leaving `source/fish.js` untouched to avoid conflicting with an in-flight underwater reef PR). Net bundle delta: +283 B raw / +443 B `criticalGzip`.
- **Automated Repo Health Gate (`source/health-gate.mjs`):**
  - Added single-command 9-check gate covering syntax across all 32 `.js`/`.mjs` files, manifest & `ww-deferred-*` integrity, standalone HTML + zero external runtime reference check, 2× SHA-256 build determinism, `budget-gate`, `wgsl-gate --static-only`, and all 3 unit checks (`wildlife`, `astro`, `stream`). Passes 9/9 in 2.5 s.
- **Multi-Preset Reproducible Benchmark Harness (`source/perf-bench.mjs`):**
  - Added zero-dependency Node 22 CDP benchmark harness testing `low`, `med`, and `high` in isolated headless Chrome instances with zero shipped app overhead.
  - Diagnosed and documented headless Chrome `?perf` `onSubmittedWorkDone()` stall and swapchain loss; added `--mode headless-read` (`?read&rf=9999`) for reliable software-renderer metrics plus `--mode perf` for real-GPU hardware runs.
  - Upgraded per-frame counts to report 20-frame averages and min..max ranges (eliminating single-frame sampling bias) and accurate `timestamp-query` diagnostics.
- **WINDWARD ∞∞ Documentation Suite:**
  - Created 10 canonical engineering docs (`WINDWARD_VISION.md`, `WINDWARD_ROADMAP.md`, `WINDWARD_ARCHITECTURE.md`, `WINDWARD_PERFORMANCE.md`, `WINDWARD_BENCHMARKS.md`, `WINDWARD_SIZE_BUDGET.md`, `WINDWARD_TESTING.md`, `WINDWARD_TECHNICAL_DEBT.md`, `WINDWARD_CHANGELOG.md`, `WINDWARD_RECURSIVE_IMPROVEMENT.md`) and updated `DEVELOPMENT_STANDARDS.md`. Left the 4 security docs to the security workstream.

---

## Verified Recent `origin/main` Milestones (Pre-Batch History)

| Commit | Date / PR | Summary |
| --- | --- | --- |
| `185f114` | `origin/main` baseline | Merged occasional sharks in swimmer-reachable water (`bf7ef83`) onto main. Measured baseline: `646.2 KiB` raw, `231.6 KiB` gzip, `196.1 KiB` brotli, `208.6 KiB` criticalGzip. |
| `b31926c` / `c1e08c1` | Shoreline SSFR fixes | Eliminated stranded dry-sand cyan blobs, near-camera smear on Key 1 wash line, and SSFR wall-of-fog blowup; tuned breaking crest and wash. |
| `fe2e7eb` / `8b77514` | PR #113 | Replaced ocean with 3-cascade spectral FFT (`ocean.js`) and 3D GPU FLIP/PIC shoreline fluid solver (`shore.js`); founder lifted hard size ceiling to `1024 KiB`. |
| `c0dbbbe` | Ancient wreck | Added sunken ancient wreck (`source/ancient-wreck.js`) on the deep plain reachable by swimming/diving. |
| `9f7a3cd` / `ae0e095` | PR #109 | Added irregular tropical tree trunks, distinct crowns, varied tropical grass, moss, and soft sand edges. |
| `0d234ef` / `94ca410` | PR #108 | Unified surf into the shallow-water surface so breaking crests remain one continuous curve. |
| `9af8714` | Foliage interaction | Dense lawn around viewer; camera body parts grass, leaves, and fronds. |
| `d14d51b` / `53fedeb` | UX / Viewpoints | Hour and Weather option chips above dock; instant 1-frame snapping across Places 1–7. |
| `3ee9ca2` / `f09ae3f` | PR #102 | Turn-taking scheduling for heavy periodic passes to prevent multi-pass frame spikes. |
| `12305e9` / `a0d9fc5` | PR #99 | Pulled waterline to beach, rounded wave crests, and clipped water/wash to sea-level shoreline. |
