# Windward Photorealism Pipeline V1 — Phase 0 Rendering Audit

| | |
| --- | --- |
| Program | Photorealism Pipeline V1 (owner-authorized Dec 8, 2026) |
| Phase | **0 — audit only** (docs; no product code in this PR) |
| Directive | Store `docs/photorealism-pipeline-v1-directive.md` |
| Author role | Cursor implementation lead |
| Verifier role | Grok (independent red-team; does not rewrite the same files) |
| Merge / Pages | Owner (Jordan) only |
| Inspected tip | Origin `main` `8464abdaa10168ca762c5b2aa10a837d211f89af` |
| Tip note | Docs tip after Natural Systems Phase 0 (`e336017` product lineage + `8464abd` seafloor-twin clarification). Packed page SHA unchanged from `e336017`. |
| Audit amend | Closes Grok Phase 0 **CONDITIONAL** Required #1–#3 on #168 (display exits, albedo authorship, §10 P0-A binding). Docs-only tip challenged: `46be7b7`. |
| Inspected at | 2026-12-08 (America/New_York) |
| Live Pages | https://jordanz00.github.io/Windward/ |
| Live / local `index.html` SHA-256 | `148601ba6e59e5a19eaf5531a050762477bd69add4b03eb28392d33d340eb06d` (812,423 bytes) |
| Build id (FNV-1a) | `cab6ce931406aca2` |
| Labels | PASS / CONDITIONAL / RETURN / **UNVERIFIED** |

**Hard constraints this program must preserve:** FFT spectral ocean (`source/ocean.js`), single-file HTML (`node source/build.mjs` → `index.html`), deterministic procedural generation (fixed seeds / mesh fingerprints), procedural audio. **No engine rewrite.** Serialize ownership with Natural Systems product phases — do not dual-rewrite the same files in the same turn.

**Governing rule:** no model or agent may declare success without independent evidence (`AEI/CHARTER.md`). SwiftShader / headless green ≠ visual PASS. Mac / discrete-GPU eye-check required for photoreal / immersion claims.

**Priority order (do not invert):** P0 color/lighting → terrain/shoreline silhouette → water/underwater optics → real-GPU evidence + perf regression + reproducible deploy. P1 PBR materials → vegetation → shadows/atmosphere → texture memory. P2 microdetail → advanced post.

---

## 1. Tip fingerprint (verified this pass)

| Check | Result | Notes |
| --- | --- | --- |
| `git rev-parse origin/main` | `8464abd…` | Matches live tip; Natural Systems Phase 0 baseline was `e336017` |
| `node source/build.mjs` | PASS | Deterministic rebuild; `id:cab6ce931406aca2` |
| `node source/health-gate.mjs` | PASS **25/25** | Includes seafloor, ocean-optics, light, underwater, world-gen |
| Budget | `criticalGzip` **244.3 KiB** / 250 target **[WARN]** | pageGzip 278.1 OK; pageBrotli 233.5 OK |
| Real-GPU visual sign-off | **UNVERIFIED** | No Mac / discrete-GPU photoreal acceptance claimed |
| Audio listen suite | **UNVERIFIED** | Mix/graph locks only |

---

## 2. Architecture inventory (rendering-relevant)

### 2.1 Module map (LOC on tip)

| File | LOC | Role |
| --- | ---: | --- |
| `source/app.js` | 4607 | Boot, WebGPU device, quality presets, pass orchestration, cull/LOD rebuild, capture |
| `source/shaders.js` | 4029 | Core WGSL string: Frame UBO, shade/tonemap, terrain, mesh, grass, water, blit/post, shadows |
| `source/shore.js` | 1868 | Nearshore FLIP/PIC + SSFR shade (preserve identity) |
| `source/fish.js` | 1769 | Reef / coral / seagrass habitats + fish draw via shared mesh path |
| `source/world-gen.js` | 1641 | Procedural plant meshes, forest mask/ecology, `Scatter` multi-LOD instancing |
| `source/underwater.js` | 1289 | `UNDERWATER_WGSL` (caustics/god rays/seabed shade) + UW mesh plant helpers |
| `source/sky.js` | 1195 | Atmosphere bake, volumetric clouds, sky panorama WGSL injected into `shaderCode` |
| `source/stream.js` | 728 | Camera-centered terrain/grass streaming + coarse LOD plates |
| `source/env.js` | 549 | Weather / wind / day-night / sun-moon → Frame UBO writers |
| `source/island.js` | 525 | Fixed-seed coast SDF + shared `seaFloorRock` geology twin |
| `source/ocean.js` | 428 | 3-cascade Tessendorf FFT → `rgba16float` 2D-array (preserve) |
| `source/bench.js` | 253 | Deferred `B`/`G` fly-through + thermal; quality lock during timed run |
| `source/gpu.js` | 41 | Bind-group / texture / pass descriptor helpers |
| `source/build.mjs` | 610 | Critical + deferred packer → deterministic single HTML |
| `source/scale.js` | 91 | Measured resolution / pass-pace scaler (fidelity-first; not silent cut) |

Packer: 22 critical + 7 deferred chunks. No runtime network fetches after load.

### 2.2 Frame / pass reality (`app.js`)

Typical encode order (cost-paced; some passes skip on alternate frames):

1. **Ocean FFT compute** (`ocean.encode`) — 3 cascades × evolve / IFFT / pack  
2. **Shore FLIP** (`shoreSim.encode`) + optional SSFR  
3. **Sky bake** (weather map, cloud shadow, panorama, dim/irr)  
4. **Far shadow map** (2048² `depth16unorm`) — terrain + mesh + grass + fish/bugs when live  
5. **Near shadow map** (~leaflet scale, eye-centered; hysteresis)  
6. **Reflection pass** (half-res scene mirror into `rgba16float`)  
7. **Main scene** (`rgba16float`, optional MSAA=4 via `?msaa=4`) — sky → terrain → mesh → grass → fish/uw veg/birds…  
8. **Lightning / cloud volume / air** offscreen  
9. **Swap blit** (`fsBlit` → preferred canvas format) + water composite overlays + fluid shade + drops  

Scene color is **linear HDR in `rgba16float`**. Swapchain writes use preferred canvas format via `navigator.gpu.getPreferredCanvasFormat()` (typically `bgra8unorm` / `rgba8unorm` — **not** `*-srgb`). Gamma is applied in-shader (`pow(..., 0.4545)` inside `tonemap()`), not via an sRGB attachment. **Do not overclaim a single display grade:** production paths usually call `present()` (which itself calls `tonemap()`), but tip also has raw `tonemap()`-only and even raw-linear debug exits — see §4.1 exit inventory.

### 2.3 Quality presets (density, not material tiers)

`app.js` `Q` table: `low` / `med` / `high` scale heightfield res, water grid, plant/fish counts, shadow cadence, sky dims, DPR/maxPx. These are **performance density presets**, not LOW/MEDIUM/HIGH/ULTRA photoreal material/lighting tiers (Phase 8 of the directive).

---

## 3. WebGPU / WGSL reality

| Topic | Tip reality |
| --- | --- |
| API | WebGPU via `navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })` + `requestDevice` |
| Optional feature | `timestamp-query` when available (bench / `?perf`) |
| Shader language | One large WGSL module from `shaderCode(hres, span, wgrid, samples)` plus separate modules: `OCEAN_WGSL`, shore sim/SSFR, sky inject, `UNDERWATER_WGSL` splice at ~L2102 |
| Pipeline helpers | `source/gpu.js` letter-coded bind layouts; `app.js` `pipe` / `lazyPipe` |
| MSAA | Off by default; `?msaa=4` enables 4× on scene/refl depth+color. Comment in `app.js`: Mac once showed stray colors under MSAA — treat as **CONDITIONAL** |
| Depth | Scene `depth32float`; shadows `depth16unorm` with slope bias |
| Max sampled textures | Water/air layouts carefully packed to stay under WebGPU 16-sampled-texture limit (cloud folded into air) |
| Software vs real GPU | Health/WGSL gates run on SwiftShader in CI/agents. **Visual PASS requires discrete/Mac GPU eye-check.** |

---

## 4. Color space, tone map, lighting, materials (truth)

### 4.1 Color / tone map

| Piece | Location | Reality |
| --- | --- | --- |
| Working color | Scene/refl/air/cloud targets | Linear `rgba16float` |
| Tonemap | `shaders.js` `tonemap` / `shoulder` | Filmic shoulder (colloquial “~ACES-like” rational — **not** ACES RRT), optional day chroma preserve (`F.day.w`), lift/contrast, then **approx sRGB encode** `pow(x, 0.4545)` |
| Present grade | `present()` | Calls `tonemap()` after underwater exposure boost / highlight knee; then vignette, mid sat, UW vignette. **Intended** production display path — **not** the only swapchain exit on tip |
| Bloom | `bloomAdd` in `fsBlit` | Cheap spatial glow above 1.15 knee in linear; not a separate HDR pipeline |
| Silhouette AA | `silhouetteAA` | Depth-edge neighbor mix (stronger when MSAA off) |
| Canvas | Preferred 8-bit unorm | **No** `bgra8unorm-srgb` path — double-gamma would break if added without removing in-shader encode |

#### Display-exit inventory (swapchain / preferred-format targets)

Tip comments near the image pipeline claim “one display transform,” but several fragment exits write the canvas (or canvas-format overlays) with **`tonemap()` alone** or raw linear. Inventory at inspected tip (`8464abd` / `shaders.js` lines):

| Exit | Path | Transform | Production vs debug |
| --- | --- | --- | --- |
| `fsBlit` default | ~L3468 | `present(linear, …)` → includes `tonemap` | **Production** (main composite) |
| `fsBlit` UW rays | ~L3460 | `tonemap(rayCol * 2.2)` **only** | Debug (`F.uwDebug` 1.5–2.5) |
| `fsBlit` UW raw/tonemap | ~L3464 | `tonemap(raw * 1.35)` or raw clamp | Debug (`F.uwDebug` other bands) |
| `fsWater` fully under | ~L3621 | `present(airOver(colU, …), …)` | **Production** |
| `fsWater` UW rays | ~L3619 | `tonemap(airOver(0) * 2.2)` **only** | Debug (`F.uwDebug` 1.5–2.5) |
| `fsWater` refract peek | ~L3680 | `tonemap(sceneCol * 1.4)` **only** | Debug (`F.uwDebug` 0.5–1.5) |
| `fsWater` refract bypass | ~L3681 | raw `clamp(sceneCol)` — **no** tonemap/present | Debug (`F.uwDebug` > 2.5) |
| `fsWater` surface / cover | ~L3748–3761 | `present(airOver(…))` (cover mixes with overlay) | **Production** |
| `fsFluidShade` | ~L4025 | `present(airOver(col, …), …)` | **Production** (shore SSFR overlay) |
| `fsDrops` | ~L3143 | `present(in.col.rgb, …)` | **Production** (spray/rain overlay) |
| `fsBug` (`insects.js`) | ~L810 / ~L871 | `present(…)` | **Production** (insect overlay) |

**Honest claim:** production looks converge on `present()` → `tonemap()` → `pow(…, 0.4545)`, but the tip is **not** a single exclusive display grade. Tip unit locks (`light-check.mjs` / `ocean-optics-check.mjs`) still assert “the one display grade” for the default blit path — that is a **blit contract**, not an inventory of every canvas-format exit. Phase 4 / P0-A must either route debug exits through `present()` or keep them explicitly labeled non-production so grade cannot drift.

**Gap vs photoreal P0:** exposure/white-balance/contrast are artistic Frame fields, not a calibrated scene-referred → display-referred pipeline with explicit Rec.709 / P3 / HDR10. No IBL cubemap; sky irradiance is baked 2D-array lookups (`skyIrr` / `skyDim`).

### 4.2 Lighting model

Central path: `shade(world, nrm, albedo, leaf, gloss)` in `shaders.js`.

- **Sun:** `F.sunDir` / `F.sunCol` with wrap diffuse; underwater uses `sunUnder()` refraction bent direction  
- **Shadows:** cascaded conceptually as far + near depth maps; `sunShadowN` with PCF8 + blocker-based penumbra span; `cloudShade` multiplies sun  
- **Sky / hemi:** `skyIrr(n)`, ground bounce constants, forest roof AO / contact AO heuristics  
- **Specular:** `microSpec` (GGX D + Schlick-ish G/F) with dielectric F0; leaves forced matte; wet sand/rock lower F0  
- **Transmission:** leaf rim/backscatter terms (not full SSS)  
- **Underwater AG blend:** `waterAmbAG` / `waterSideAG` / caustics / biolum veil when `F.under` high  
- **Env drive:** `env.js` → Frame (`day`, `wx`, `wind`, `bolt`, mood/lit vectors)

**Not present:** metallic workflow, clearcoat lobe, anisotropy, area lights, screen-space reflections (planar water reflection pass only), contact hardening beyond shadow penumbra heuristic, GI / light probes.

### 4.3 “Materials” today

There is **no unified PBR material system**. Albedo/gloss/leaf come from:

| Source | Mechanism |
| --- | --- |
| Terrain | Procedural `terrainAlbedo` (sand/grass/rock/moss/strata) — color math, not textures |
| Meshes | Vertex `col` + `kind` channels; `fsMesh` leaf cell micro-variation |
| Grass | Instanced blades + `fsGrass` |
| Water | Analytic Fresnel / GGX glint / absorption (`W_SIG`, `W_KD`, `waterColumn`) |
| UW seabed | `uwSeabedShade` in `underwater.js` WGSL |
| Fish / coral | Vertex colors + species tint; coral/leaf kinds |

**Albedo authorship (required honesty):** procedural and vertex RGB on tip are **look-space authored colors** (artist-tuned RGB for the current filmic grade). They are **not** documented linear reflectance / scene-referred `baseColor`. Phase 1 must not rename them `baseColor` as if physically calibrated; any future linear-reflectance contract needs an explicit authorship migration + real-GPU stills.

**No albedo/normal/ORM texture atlas.** Procedural noise + vertex color only. Numbered Phase 1 (unified PBR presets) is a **P1** directive item and must not invent huge texture packs — and must not ship ahead of §10 P0-A lighting (see binding below).

---

## 5. Shadows, fog, underwater, water optics

### 5.1 Shadows

| Item | Reality |
| --- | --- |
| Far map | 2048², island-scale, coarsest plant LOD, reach cull |
| Near map | High-res around eye for leaflet contact; alternate-frame + hysteresis |
| Filtering | Comparison sampler + 8-tap rotated PCF; blocker gap widens penumbra |
| Casters | Terrain, mesh (crown gaps via `fsShadowMesh`), grass, fish, bugs |
| Limits | No cascaded shadow maps beyond 2 maps; no soft ray-traced AO; forest “roof” is analytic, not shadowed GI |

### 5.2 Fog / atmosphere

| Item | Reality |
| --- | --- |
| Air | `airKeep` / `airMix` / `hazeColor` + volumetric `fsAir` / `fsCloudVol` |
| Water fog | `applyFog` mixes air vs `waterFogIn` by `underK()`; depth-scaled `W_SIG` |
| Storms | Bolt volume + cloud scatter (`fsBoltVol`, `boltAt`) |
| Limits | Not a full aerial-perspective LUTs / multiple-scattering atmosphere; humidity/storm are Frame knobs |

### 5.3 Water / underwater

| Item | Reality |
| --- | --- |
| Open sea | Spectral FFT displacement + continuous `seaLod` (preserve) |
| Nearshore | FLIP/PIC + SSFR composite (`fsFluidShade`) — preserve |
| Surface shade | `fsWater`: Fresnel, dual-lobe GGX glitter, foam, column absorption, planar refl |
| Underwater | `F.under` latch; caustics/god-ray web from FFT slopes (`uwLensWeb`); seabed shade; refraction bent sun |
| Debug | `F.uwDebug` modes in blit/shade for caustic / transmittance isolation |
| Limits | No multi-scatter volume path-tracer; deep abyss lighting is stylized biolum; shoreline still the hardest visual seam (owner P0 preference: inbound waves / wet sand) |

---

## 6. Geometry, LOD, instancing

| System | File | Reality |
| --- | --- | --- |
| Island SDF / heights | `island.js` + height tex | Fixed-seed coast; seafloor rock twin with WGSL structural mirror |
| Plant scatter | `world-gen.js` `Scatter` | Multi-LOD prototypes, cell-sorted cull, distance cuts + fade quantize |
| Mesh fade | `fsMesh` | MSAA sample-mask cross-fade; non-MSAA hard midpoint (anti-haze policy) |
| Streaming | `stream.js` | Terrain/grass rings; ocean/clouds stay global |
| Water LOD | `seaLod` / `waveWeights` | Continuous geom LOD — preference: no hard water pop |
| Fish / reef | `fish.js` | Instanced habitats; share mesh/shadow pipelines |
| UW flora | `underwater.js` | 3-LOD coral/veg/boulders planted into world |

**Silhouette gap (P0):** terrain/shoreline macro shape and wet-sand transition still dominate “fake” reads more than missing PBR textures. Forest crown LOD flicker historically mitigated; still watch high-altitude handoffs.

---

## 7. Build / evidence / bench

| Tool | Role |
| --- | --- |
| `source/build.mjs` | Deterministic pack; `--check-repro` |
| `source/wgsl-gate.mjs` | Browser WGSL compile + load |
| `source/health-gate.mjs` | 25 unit/static locks |
| `source/budget-gate.mjs` | Size tiers (warn/target/ceiling) |
| `source/bench.js` | In-page timed path; locks quality; GPU ms when timestamps exist |
| `source/perf-bench.mjs` | Headless/automation harness |

**Photoreal claims need:** real-GPU before/after stills + bench FPS/GPU ms at fixed preset — not SwiftShader alone.

---

## 8. Limitations (honest)

1. **No unified material contract** — albedo/rough/F0 are ad hoc per shader path; albedo is look-space RGB, not documented linear reflectance.  
2. **No texture-based PBR** — by design today; Phase 2 must stay procedural / tiny.  
3. **Display pipeline is gamma-in-shader to 8-bit canvas** — not HDR display, not color-managed; `present()` is primary but not exclusive (`tonemap`-only debug exits exist).  
4. **Lighting is single-sun + baked sky** — no true GI.  
5. **Shadows are two depth maps** — contact and forest interiors remain approximate.  
6. **Underwater optics are strong heuristics** — not measured water IORs / spectral scattering tables end-to-end.  
7. **MSAA is optional and historically Mac-risky.**  
8. **`criticalGzip` already WARN** — photoreal phases must earn bytes; no bloat for fake close-ups.  
9. **SwiftShader ≠ visual PASS.**  
10. **Natural Systems concurrent** — serialize file ownership with seafloor/forest product work.  
11. **Directive phase numbers vs priority** — numbered Phase 1 is “Unified PBR” (P1 priority) while Phase 4 is “Photoreal lighting” (P0). **Execution follows §10 / priority order, not phase number order.**

---

## 9. File-level plan for Phases 1+ (proposal)

Priority gate: **P0 lighting / geometry / water before textures.** Numbered Phase 1 below is a **later** product step; it must **not** invert P0.

### Phase 1 — Unified PBR material pipeline + presets (**P1** — after §10 P0-A/B/C)

| Touch | Change |
| --- | --- |
| `source/shaders.js` | Introduce shared `Material` / `evalBRDF` used by `shade`, `fsTerrain`, `fsMesh`, `fsGrass`; map existing leaf/gloss/wet with **explicit look-space vs linear authorship** (do not silently relabel look RGB as calibrated `baseColor`) |
| `source/underwater.js` | Route `uwSeabedShade` / UW veg through same BRDF helpers where above-water parity matters |
| `source/app.js` | Optional Frame material tuning vectors; **no** new texture binds yet |
| Tests | Extend `light-check.mjs` / add material-unit lock for F0/energy ranges |

**Out of scope until P0 stills on real GPU:** albedo atlases, microdetail, “photoreal materials” claims, engine rewrite. Unamended Phase 1 PBR that skips §10 → **RETURN** (Grok challenge bar).

### Phase 2 — Procedural texture generation (P1, after P0 lighting looks right)

| Touch | Change |
| --- | --- |
| New small module or `shaders.js` helpers | Tileable procedural albedo/rough/normal **functions** (or tiny runtime noise 3D already present) — not downloaded packs |
| `fsTerrain` / `fsMesh` | Sample procedural maps in BRDF |
| Budget | Prove gzip delta; abort if ceiling threat without fidelity win |

### Phase 3 — Photoreal procedural modeling (macro/meso/micro)

| Touch | Change |
| --- | --- |
| `island.js` / terrain WGSL | Shoreline silhouette, cliff bevel, wet-sand meso (P0 geometry) |
| `world-gen.js` | Crown/trunk meso detail only after lighting/silhouette pass review |
| `fish.js` / `underwater.js` | Hold wildlife expansion until forest/seafloor validated (Natural Systems rule) |

### Phase 4 — Photoreal lighting (P0)

| Touch | Change |
| --- | --- |
| `shaders.js` `shade` / `present` / `tonemap` | Exposure consistency, sun/sky energy, underwater window (already partially locked in `light-check`) |
| `env.js` / `sky.js` | Shared illuminant; reduce dual lighting clocks |
| Evidence | Real-GPU stills: noon / golden / overcast / underwater |

### Phase 5 — Atmosphere + water optics (P0)

| Touch | Change |
| --- | --- |
| `shaders.js` water fog / `fsWater` | Column absorption, foam lighting, shore wetness continuity |
| `ocean.js` | **Preserve** FFT; optics only in shade/composite |
| `shore.js` | Preserve FLIP; improve SSFR composite grade only as needed |
| `underwater.js` | Caustic/god-ray energy vs surface Fresnel coherence |

### Phase 6 — Shadows / occlusion / post (justify every pass)

| Touch | Change |
| --- | --- |
| `app.js` shadow bake | Only if P0 stills show contact/forest failure |
| `fsBlit` / water debug exits | Bloom/AA/vignette stay in linear before `present()`; collapse or label raw `tonemap()`-only / raw-linear exits so production grade cannot drift |

### Phase 7 — Efficiency + fixed-quality benches

| Touch | Change |
| --- | --- |
| `bench.js` / `perf-bench.mjs` | Fixed cameras + locked preset; GPU ms regression |
| `scale.js` | Document when dyn scale engages; photoreal benches lock it off |

### Phase 8 — Quality presets LOW/MEDIUM/HIGH/ULTRA

| Touch | Change |
| --- | --- |
| `app.js` `Q` | Separate **visual** tiers (shadow res, water samples, cloud steps) from today’s density knobs; map ULTRA carefully vs budget |

### Phase 9 — Visual QA captures

| Touch | Change |
| --- | --- |
| Capture hooks in `app.js` | Fixed named viewpoints (forest, coast, ocean, underwater) before/after |
| Docs / AEI evidence | Immutable stills; SwiftShader labeled UNVERIFIED |

### Phase 10 — Tests + acceptance docs

| Touch | Change |
| --- | --- |
| `*-check.mjs` / health-gate | Numeric locks for BRDF energy, fog, water Fresnel |
| `docs/` + `AEI/AGENT_LEDGER.md` | Only after independent verifier + owner GPU |

---

## 10. Recommended first implementation PR after Phase 0 (not this PR)

**Execution binding (Grok CONDITIONAL #168):** the **first product PR** after this audit lands is **§10 P0-A** (shared lighting/BRDF contract + Frame lighting units + display-exit honesty). Numbered Phase 1 “Unified PBR” is a **P1** item — it must **not** ship textures/microdetail or claim photoreal materials before P0 lighting / shoreline silhouette / water-optics stills on **real discrete GPU**. Phase number order ≠ priority order.

**P0-A — Lighting contract only (FIRST product PR):** extract shared BRDF helpers + document Frame lighting units; inventory/fix display exits (`present` vs raw `tonemap`); no geometry/texture churn. Files: `shaders.js`, `light-check.mjs`, maybe `env.js` comments/writers.  
**P0-B — Shoreline silhouette / wet sand:** `shaders.js` `fsTerrain` + `island.js` only if Natural Systems is not touching the same lines.  
**P0-C — Water optics coherence:** `fsWater` + `underwater.js` caustic energy vs `present()` — preserve FFT/FLIP.

Do **not** start numbered Phase 1 PBR or Phase 2 textures until P0-A (then B/C) stills improve on real GPU.

---

## 11. Cross-links

- Directive (store): photorealism-pipeline-v1-directive.md  
- Sibling baseline: [`natural-systems-baseline.md`](natural-systems-baseline.md) (tip was `e336017`; this audit re-verified `8464abd`)  
- Grok challenge ledger (store): `internal/photorealism-phase-reviews.md` — Phase 0 **CONDITIONAL** on #168 @ `46be7b7`; Required amend = this revision  
- Broader eng: [`WINDWARD_MASTER_AUDIT.md`](WINDWARD_MASTER_AUDIT.md), [`REALISM_ROADMAP.md`](REALISM_ROADMAP.md)  
- AEI: `AEI/CHARTER.md`

---

## 12. Phase 0 acceptance (this document)

| Criterion | Status |
| --- | --- |
| Inspected live Origin tip | PASS — `8464abd` |
| Documented WebGPU/WGSL, color, tonemap, shadows, fog, UW, limits | PASS (this file) |
| Display-exit inventory (`present` vs raw `tonemap`) | PASS (§4.1) — closes Grok Required #1 |
| Albedo look-space authorship stated | PASS (§4.3) — closes Grok Required #2 |
| First product PR bound to §10 P0-A; Phase 1 must not invert P0 | PASS (§10) — closes Grok Required #3 |
| File-level Phases 1+ plan with P0 before textures | PASS (§9–§10) |
| No product code / no merge / no Pages | PASS |
| No engine rewrite; preserve FFT / single-HTML / deterministic gen | PASS (constraints stated) |
| Independent Grok red-team of this audit | **CONDITIONAL** @ `46be7b7` → amend filed; re-challenge pending |
| Real-GPU photoreal claim | **N/A** this phase |
