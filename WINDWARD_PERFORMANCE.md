# Windward Performance & 200× Evaluation Matrix

> **Tip baseline (Natural Systems Phase 5):** [`docs/performance-baseline.md`](docs/performance-baseline.md) on Origin tip `7d76579` + immutable [`docs/artifacts/perf-bench-7d76579-headless-read.json`](docs/artifacts/perf-bench-7d76579-headless-read.json). Tables below are **historical Stage archive** unless re-verified on that tip.
>
> **Honest Measurement Boundary:** Every runtime number below was measured on **headless Chrome + SwiftShader (CPU software WebGPU)** using `node source/perf-bench.mjs --presets low,med,high --frames 20 --save` (`?read&rf=9999` offscreen mode). SwiftShader faithfully measures **startup phases, CPU command encoding, draw/pass/dispatch counts, GPU resource counts/bytes, JS heap, and network/error hygiene**. It does **NOT** measure real discrete/integrated GPU render frame time, shader ALU/bandwidth bottlenecks, or visual quality. All real-GPU frame-time fields are explicitly marked **Unmeasured (pending discrete/integrated GPU run)**.

## 1. Software-renderer baselines


The Stage 13 table later in this section is the run on Origin `1cee349`. The paired table here is the pipeline-deferral session. Both are headless Chrome + SwiftShader `[SOFTWARE]`. Neither is an M1 Pro result.

### Paired pipeline-deferral run (2026-12-04)

Same command and VM as the “before” column: `node source/perf-bench.mjs --presets low,med,high --frames 20 --mode headless-read`. The after column is build `ca5bcc223bc639c1` (page SHA-256 `a0e25762…`). The committed page is SHA-256 `5ac26b7e5ae0fc8724ffd6dee6739ec549422fdb3b20cb1bd94eb7dd6ff5fceb`, which adds only a filter so a device-loss reload does not log in-flight pipeline rejections. That filter does not create pipelines. On that page the WGSL gate’s recovery load reached ready in 5,221 ms (one software-rendered load, not the three-preset bench). This is not an M1 Pro measurement and it is not a visual-quality result.

First-frame pipelines now compile before Enter. Lightning, birds, fish (deep-sea uses that same pipeline), underwater plants, insects, and the touch-ripple sim compile on the first draw that needs them. The unused `vsShore` / `vsBreaker` pipelines are not created. Wave spray, rain, and motes share `fsDrops`, and the opening composite draws the spray batch, so that pipeline stays on the first-frame path.

| Metric | `low` before → after | `med` before → after | `high` before → after |
| --- | ---: | ---: | ---: |
| Env ready (`ready`) | 8,079 → 5,333 ms | 7,605 → 5,299 ms | 7,894 → 5,386 ms |
| Pipelines mark (`pipelines`) | 8,048 → 5,300 ms | 7,570 → 5,263 ms | 7,845 → 5,343 ms |
| First frame (`frame1`) | 8,057 → 5,308 ms | 7,578 → 5,271 ms | 7,854 → 5,351 ms |
| Render pipelines at sample end | 31 → 23 | 31 → 23 | 31 → 25 |
| Compute pipelines | 21 → 21 | 21 → 21 | 21 → 21 |
| Draws / frame (avg, min..max) | 286.8 (201..293) → 283.8 (198..290) | 369.5 (369..371) → 365.8 (364..371) | 429.3 (428..431) → 410.7 (322..422) |
| Render passes | 11.5 (11..13) | 11.5 (11..13) | 11.5 (11..13) |
| Compute passes / dispatches | 3 / 29 | 3 / 31 | 3 / 33 |
| CPU frame avg / p95 | 1.12 / 3.1 → 1.06 / 3.0 ms | 1.81 / 4.9 → 1.07 / 1.8 ms | 1.17 / 2.4 → 1.22 / 2.7 ms |
| GPU buffers | 134 / 47.2 MB → 137 / 47.3 MB | 138 / 50.7 MB → 142 / 50.7 MB | 139 / 57.2 MB → 143 / 57.2 MB |
| External network / console errors | 0 / 0 | 0 / 0 | 0 / 0 |

Ready time fell 2.3–2.7 s. The pipelines mark moved with it, so the saving is the compile that no longer runs before the first picture. On `high`, the 20-frame window still overlaps deferred compiles (draw min 322, max 422). Passes and dispatches did not change. Shader code for the deferred systems is unchanged; a draw is skipped only until that pipeline exists. Real-GPU frame time remains unmeasured.

Critical gzip is 226.7 KiB (was 226.5 KiB on this pair), under the 250 KiB target and the 1024 KiB cap.

### Stage 11 — scaler and compile breakdown (2026-12-04, headless Chrome + SwiftShader `[SOFTWARE]`)

Before is this session's baseline on `0c93deb` (build `be44567a70fc4b52`), after is build `6d1a71296fc48125`. Same command: `node source/perf-bench.mjs --presets low,med,high --frames 20 --mode headless-read`. This is not the older pair in the table above, not an M1 Pro measurement, and not a visual-quality result. `?dyn=0` is on, so the scaler does not run during these frames.

| Metric | `low` before → after | `med` before → after | `high` before → after |
| --- | ---: | ---: | ---: |
| Env ready | 5,451 → 5,514 ms | 5,199 → 5,203 ms | 5,290 → 5,239 ms |
| CPU frame avg / p95 | 0.86 / 3.2 → 0.92 / 2.1 ms | 1.23 / 2.1 → 1.58 / 3.8 ms | 0.87 / 1.2 → 1.08 / 2.0 ms |
| CPU sim / encode (after only) | 0.34 / 0.27 ms | 0.68 / 0.57 ms | 0.46 / 0.21 ms |
| Draws / frame (avg) | 304.4 → 299.6 | 381.5 → 380.8 | 398.6 → 398.1 |
| Render passes | 11.5 | 11.5 | 11.5 |
| GPU buffers | 47.3 MB | 50.7 MB | 57.2 MB |

Ready moved by tens of milliseconds. That is the noise of this software compile, not a speedup. Draws, passes, and buffer bytes stayed on the previous row. Cull stayed 0 ms because the camera is still after Enter.

The parallel completion list ends at `drops` / `ocean.pack` (~5.1–5.5 s). Those names include queue wait. Exclusive times, `high` only, `node source/perf-bench.mjs --presets high --frames 12 --pipes serial` (ready **7,817 ms**, not the shipped boot):

| Pipeline | Exclusive ms | Pipeline | Exclusive ms |
| --- | ---: | --- | ---: |
| `terrain` | 1,464 | `drops` | 258 |
| `water` | 1,432 | `air` | 156 |
| `sky` | 1,342 | `cloudShadow` | 140 |
| `fluidShade` | 721 | `weather` | 137 |
| `mesh` | 518 | `shadowMesh` | 103 |
| `grass` | 371 | `blit` / `skyDim` | 86 |
| `cloud` | 311 | `skyIrr` | 78 |
| `skyBake` | 260 | ocean compute (4) | 16–55 |

Sum of the 22 boot pipelines: **7,695 ms**. Parallel ready on the same preset stayed **5,239 ms**, so the shipped path still overlaps the compiles. Do not boot serially. The next real cut is `terrain`, `water`, and `sky` (about 4.2 s of the 7.7 s), without dropping the opening picture. `ocean.pack` is 16 ms.

`criticalGzip` on the Stage 11 build is **229.800 KiB** (was 229.331 KiB), under the 250 KiB target and the 1024 KiB cap. The exclusive times above were not re-run for Stage 13.

### Stage 13 — current page (2026-12-04, headless Chrome + SwiftShader `[SOFTWARE]`)

Origin `main` `1cee349`, build id `289bbfdc4d949306`, page SHA-256 `5ef5be46f1f68f8256529aef357d4ab793d156ff3455f4282c9aef495fdc6a4e`. Command: `node source/perf-bench.mjs --presets low,med,high --frames 20 --mode headless-read`. `?dyn=0` is on, so the scaler does not run during these frames. Not an M1 Pro measurement and not a visual-quality result. This is a single session, not a paired before/after against Stage 11.

| Metric | `low` | `med` | `high` |
| --- | ---: | ---: | ---: |
| Env ready | 5,209 ms | 5,286 ms | 5,584 ms |
| Heights / planting | 259 / 750 ms | 402 / 962 ms | 601 / 1,307 ms |
| CPU frame avg / p95 | 0.96 / 1.6 ms | 1.48 / 3.4 ms | 0.99 / 1.7 ms |
| CPU sim / encode | 0.27 / 0.36 ms | 0.56 / 0.56 ms | 0.40 / 0.16 ms |
| Draws / frame (avg, min..max) | 304.3 (303..308) | 379.8 (379..384) | 398.1 (396..404) |
| Render passes | 11.5 (11..13) | 11.5 (11..13) | 11.5 (11..13) |
| Dispatches | 29 | 31 | 33 |
| Render / compute pipelines | 23 / 21 | 23 / 21 | 24 / 21 |
| GPU buffers | 136 / 47.3 MB | 140 / 50.7 MB | 141 / 57.2 MB |
| JS heap used / total | 150.6 / 194.2 MB | 141.2 / 191.8 MB | 161.8 / 204.3 MB |
| External network / console errors | 0 / 0 | 0 / 0 | 0 / 0 |

GPU timestamp unresolved on this software renderer. Parallel pipeline names still include queue wait. On `high` the list ends at `ocean.pack` **5,511 ms**. That is not the pack shader's cost. Stage 11 measured that shader at **16 ms** when compiled alone. `criticalGzip` is **231.4 KiB**.

Stage 11's `high` ready on an earlier session was 5,239 ms. This session's `high` ready is 5,584 ms. Those are different builds and different process starts. This batch does not call that a regression or a speedup.

### Earlier session (build id `c9f5338ef236`, rebased on `origin/main` `a22f6ae5`)

These rows are from a previous session on this class of VM. The paired before/after above is the comparison for the pipeline change. They are not the same run.

### Startup & Frame Telemetry (Headless Chrome + SwiftShader `[SOFTWARE]`)

| Metric | `low` (921×518) | `med` (1152×648) | `high` (1280×720) | Real GPU Status |
| --- | ---: | ---: | ---: | --- |
| Device ready (`device`) | 33 ms | 27 ms | 33 ms | Pending |
| Terrain heights (`heights`) | 413 ms | 549 ms | 1,005 ms | Pending |
| Forest/scene planting (`planting`) | 1,182 ms | 1,391 ms | 2,130 ms | Pending |
| Ocean FFT init (`ocean`) | 1,364 ms | 1,596 ms | 2,314 ms | Pending |
| Shore FLIP/PIC init (`shore`) | 1,659 ms | 1,914 ms | 2,578 ms | Pending |
| Async pipelines compiled (`pipelines`) | 9,868 ms | 9,625 ms | 10,313 ms | Pending |
| First frame (`frame1`) | 9,879 ms | 9,634 ms | 10,323 ms | Pending |
| Env ready (`ready`) | 9,913 ms | 9,667 ms | 10,366 ms | Pending |
| CPU frame encode avg / p95 | 1.63 ms / 4.8 ms | 1.65 ms / 3.8 ms | 2.31 ms / 4.5 ms | Pending |
| CPU cull avg | < 0.05 ms | < 0.05 ms | < 0.05 ms | Pending |
| Submit interval avg / p95 / max (rAF-paced) | 16.53 / 20.3 / 20.3 ms | 16.65 / 22.8 / 23.1 ms | 16.27 / 21.0 / 21.4 ms | Pending |
| GPU timestamp query (`gpuMs`) | 0 / unresolved (SwiftShader) | 0 / unresolved (SwiftShader) | 0 / unresolved (SwiftShader) | **Unmeasured (real GPU required)** |
| Draws / frame (avg, min..max) | 286.8 (201..293) | 369.5 (369..371) | 429.1 (428..431) | Hardware-independent |
| Indexed draws / frame | 277.3 (192..282) | 360.0 | 419.6 (419..420) | Hardware-independent |
| Render passes / frame | 11.5 (11..13) | 11.5 (11..13) | 11.5 (11..13) | Hardware-independent |
| Compute passes / dispatches | 3 / 29 | 3 / 31 | 3 / 33 | Hardware-independent |
| GPU buffers (count / bytes) | 134 / 47.2 MB | 138 / 50.7 MB | 139 / 57.2 MB | Hardware-independent |
| GPU textures | 31 | 31 | 31 | Hardware-independent |
| Render / compute pipelines / shaders | 31 / 21 / 7 | 31 / 21 / 7 | 31 / 21 / 7 | Hardware-independent |
| JS heap used / total | 123.1 / 186.1 MB | 140.5 / 192.2 MB | 154.8 / 204.6 MB | Pending |
| External network requests | 0 | 0 | 0 | Verified |
| Console / GPU errors | 0 | 0 | 0 | Verified |

### Immediate Bottlenecks Evident From Baseline Data
1. **Cold-start shader/pipeline compilation still dominates boot.** On this software run, ready is 5.2 / 5.3 / 5.6 s and the world is built by the shore mark (1.0 / 1.3 / 1.7 s). The rest is the first-frame set (sea, sky, clouds, land, plants, grass, shadows, air, spray). The last exclusive breakdown is still Stage 11: terrain 1,464 ms, water 1,432 ms, sky 1,342 ms on `high`. It was not re-run here.
2. **CPU heightfield + planting on this run:** 259+750 = 1,009 ms on `low`, 402+962 = 1,364 ms on `med`, 601+1,307 = 1,908 ms on `high`. A reduction has not been measured.
3. **Draw-call count on this run:** 304 / 380 / 398 draws per frame with the camera still. CPU p95 was 1.6 / 3.4 / 1.7 ms. The cost of those draws on a discrete GPU is unmeasured.
4. **Real-GPU frame time is unmeasured.** SwiftShader timestamps stay unresolved. `?perf` now stops waiting after **750 ms** and records `timeout`, not a GPU time (section 0 of `WINDWARD_RECURSIVE_IMPROVEMENT.md`). The bench's software numbers still come from `--mode headless-read`.

---

## 2. WINDWARD ∞∞ 12-Dimension Evaluation Matrix

Per `infinity-infinity-directive.md`, "200×" is an engineering ambition, never a literal claim or fabricated multiplier. Each dimension tracks an honest current baseline and concrete measurable criteria.

| # | Dimension | Current Verified Baseline | Concrete Measurable Criteria for Next Cycles |
| --- | --- | --- | --- |
| 1 | **Visual Quality** | Unverified on a discrete GPU. This batch's SwiftShader load reached `playing:true` with 0 console errors. That is a software renderer, not a picture and not a sign-off. The caustic-ridge still from the fix batch is the same kind of frame. | A discrete-GPU look at Keys 1–8, including a deep dive, before any visual is called done. |
| 2 | **Ocean** | Traveling 3-cascade FFT. CPU mirror: correlation **0.861**, whitecap **1.60%**, shore RMSE **0**. FLIP/PIC shoreline remains. No GPU milliseconds. | Measured real-GPU FFT + FLIP ms/frame, then a discrete-GPU look at the shore handoff. |
| 3 | **Atmosphere** | `chapScale` and the shared cloud light march match a fine integral in `sky-check.mjs`. 96³ noise, weather map, and the panorama are unchanged in role. Not a picture. | Measured volumetric cloud ms/frame on a real GPU. |
| 4 | **Ecosystem** | Shared `wwSimBand` / `wwFlockStep` / `wwWeatherDrop`. Bird neighbour scans drop past per-species `simNear` (180-frame run: 60,636 of 187,592 pair iterations, 67.6% skipped). Fish schools use the same band, stride, frustum, and draw packer. Shower lowers coastal flocks 6.87 m and frigates 1.39 m on the check's first frame. Fish force integration stays in `fish.js`. SwiftShader load only. | Discrete-GPU eye-check of flocks and rain shelter. Do not fold the fish force loop into `wwSteer3D` without a measured schooling change. |
| 5 | **Procedural Generation** | Shore-following beach detail and interior forest zoning (`terrain-zone-check.mjs`). This software run: planting **750 / 962 / 1,307 ms**. | A measured cut in planting. The old "< 400 ms on high" line was a wish, not a result. |
| 6 | **Performance** | This software run: ready **5,209 / 5,286 / 5,584 ms**, CPU about **1.0 / 1.5 / 1.0 ms**, cull 0 while still. Scaler starts at full quality and did not run (`?dyn=0`). Exclusive compile times are the Stage 11 row, not this run. Real-GPU ms **unmeasured**. | Cut terrain/water/sky compile without dropping the opening picture. Do not treat a parallel completion timestamp as a shader's cost. |
| 7 | **Architecture** | 26 JS modules, one HTML file. `app.js` is **4,236** lines. Plant meshes are `world-gen.js` (1,369) and the voice graph is `audio.js` (409). The pass list stayed. No render graph. | Leave the pass list until a measured split beats it. Four deferred chunks still eval before frame 1. |
| 8 | **Reliability** | `wgsl-gate.mjs` on SwiftShader: compile, `playing:true`, thermal `{n:10, cut:2, rise:2.3}`, device-loss `attempts: 1`. `view-check` 8/8 is geometry, not a rendered soak. | A longer soak on a real GPU: viewpoints, preset switches, resize, device-loss. |
| 9 | **Testing** | `health-gate.mjs` **20/20 in 4.2 s**, budget gate, security gate, WGSL gate **18.0 s**, 3-preset bench **21.9 s**, `view-check` **1.5 s**. The CPU checks cover ocean, sky, light, terrain, underwater (including the ridge hold), audio mix, audio graph, world-gen, scale, explore, wildlife, astro, and stream. | Real-GPU benchmark runner. No golden-image claim until a discrete GPU is in the loop. |
| 10 | **Security** | Security gate passed inside health. `extNet=0` on the bench. Zero npm runtime dependencies. Posture stays in `WINDWARD_SECURITY.md`. | Unchanged workstream. This batch did not add crypto. |
| 11 | **Development Process** | `node source/build.mjs` **3.4 s** on this run and did not change `index.html`. Health **4.2 s**. The ~94× `packCode()` figure is the earlier measurement. Pre-commit still does not run the health gate. | CI wiring of health and the bench. |
| 12 | **User Experience** | Phone: left 38% sticks, the rest looks, and a look sample returns no wish. Approach to 63% of a step stays 90.9 / 166.7 / 111.1 ms (land / swim / fly). This software run's ready time is above. Not a handset test and not an M1 Pro figure. | A coarse-pointer pass on a phone, and a real-GPU cold start. |
