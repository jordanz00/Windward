# Abyssal Garden — Technical Review (Windward)

**Status:** research / docs only (Agent A, Team 1). **No AG code imported into `source/`. No Pages.**  
**Upstream:** [Noniv/abyssal-garden](https://github.com/Noniv/abyssal-garden) · Live: https://noniv.github.io/abyssal-garden/  
**License:** MIT — Copyright (c) 2026 **Maksymilian Dendura** (see [`THIRD_PARTY_CODE_PROVENANCE.md`](THIRD_PARTY_CODE_PROVENANCE.md)).  
**Directive:** store `docs/abyssal-garden-adoption-directive.md` · CEO assign `internal/overnight-assign-abyssal-garden-research.md`.  
**Independent challenge:** store `internal/abyssal-garden-review-b.md` (Agent B) — addressed below before PR.  
**Inspected:** shallow clone of `main` (2026-12-07); readable `source/src/*`. Bundled demo ≈ **96 KiB** HTML (`index.html` ~99 514 B). AG is a **bounded underwater diorama**, not an island ecosystem.

This review maps AG algorithms to exact locations, credits **already-in-Windward deltas**, and states hard rejects. It does **not** approve code adoption, invent GPU parity, or replace Windward FFT ocean / ecological audio.

Companions: [`ADOPTION_MATRIX.md`](ADOPTION_MATRIX.md) · [`PERFORMANCE_COMPARISON.md`](PERFORMANCE_COMPARISON.md) · [`INTEGRATION_REPORT.md`](INTEGRATION_REPORT.md) · [`THIRD_PARTY_CODE_PROVENANCE.md`](THIRD_PARTY_CODE_PROVENANCE.md).

**Product priority:** AG research is **secondary** to #162 seafloor and #163 forest (**CEO AWC**, not HOLD/RETURN). Substantial future code adoption needs **H+I + CEO**.

---

## 0. Windward deltas already present (do not rediscover as net-new)

Independent B F5 — credit these before any “adopt” language:

| Pattern | Windward location | Delta still open |
| --- | --- | --- |
| Spatial plant cell-sort | `source/world-gen.js` (~L1231+) — comment: “Abyssal Garden cell-sort idea” | Merged draw-run quality vs AG `drawCells`; UW/props coverage |
| GPU `timestamp-query` + async MAP_READ ring | `source/app.js` (~L1517–1558, ~L3876+) — comments cite AG path | Drive **bottleneck-aware** levers from pass ms (`perf-drain.js`), not only FPS |
| Adaptive resolution `dynScale` | `app.js` + `source/scale.js` (`wwScaleStep`) | GPU-ms band targeting; persist settled scale/det like AG `pix`/`det` |
| Quality presets + `deviceMemory` / device-loss | `app.js` `detectQuality`, `onDeviceLost`; `wgsl-gate.mjs` smoke | Prefer **in-session** recovery over AG full reload; optional crash-flag demote |
| UW swim-speed rush + bubble bursts | `audio.js` (~L134–144, ~L259); `app.js` (~L4144+) — tagged Abyssal | Schedule discipline check; **reject** AG pad/chime/whale identity |
| Dev bench style | `source/bench.js` — “Abyssal Garden–style” MIT-inspired | — |
| Spectral-FFT caustics / god rays | `underwater.js` `uwLensWeb` / `uwCaustic` / `uwGodRays` | **Superior class** to AG `caus()`; keep; optional half-res shaft **structure** only |

---

## 1. Source map

| AG file | ~LOC | Role |
| --- | ---: | --- |
| `source/src/math.js` | 214 | PRNG, fbm, quaternions, **naive Surface Nets**, `sampler3`, `Mesh` / icosphere |
| `source/src/world.js` | 557 | Hand `MESAS`/`ARCHES`/`HOLES`/`CLEARS`, SN terrain, kelp/instances, SDF fluke, ship/manta |
| `source/src/shaders.js` | 782 | Density compute, caustic water tex, fog, solids/leaves, half-res shafts, post |
| `source/src/main.js` | 643 | Device, density readback, collision bricks, `drawCells`, timestamps, adaptive `pix`/`det`, reload-on-loss |
| `source/src/audio.js` | 71 | Fixed graph; `setInterval(..., 100)` ≈10 Hz |
| `source/src/quality.js` | 14 | LV→`THIN`/`SHADOW`/`AA`/`WATER`/`RAYN`; `localStorage.abyssal` |
| `source/src/dev.js` | 39 | Fly + bench (dev only) |

---

## 2. Technique A — Geology (density / Surface Nets / SDF)

### Exact locations

| Piece | Where |
| --- | --- |
| Grid | `math.js` L54–56: `NX,NY,NZ=512,80,512`, `VS=0.75`, origin `-192,-56,-192` → **~384×60×384 m** box |
| Surface Nets | `math.js` L58–114 `surfaceNets` — naive dual contour (one vertex / active cube) |
| Density WGSL | `shaders.js` `W_DENS` L28–90 — FBM warp + **hand** mesa/arch/hole/clear primitives + Worley detail |
| Primitive tables | `world.js` L5–35 — authored set dressing around six viewpoints (not a general geology API) |
| Dispatch | `main.js` L143–173 — storage `NX*NY*NZ*4` = **80 MiB** f32 (512×80×512×4); GPU + CPU copy |
| Speck cleanup | `main.js` L166–172 — connectivity flood; floaters → water |
| Mesh | `world.js` `buildTerrain` L55–82 — SN + gradient normals + XZ cell-bucketed indices |
| Collision | `main.js` L174–192 — ~2 MB snorm bricks near reach |
| SDF prop | `world.js` `meshFluke` L441–472 |

### Hard stance (Independent B F1–F3)

1. **Reject wholesale Surface Nets / full-world density as Windward seafloor.** Scale mismatch: AG’s **80 MiB** density alone for ~384 m XZ, plus ~300 MB gen RAM (`main.js` L326–328), vs Windward island ~±550 m + open-ocean bed. Naïve island+abyss SN is memory/time hostile and fights tiled/streaming heightfields.  
2. **Heightfields remain the default** for shelves, slopes, trenches, seamounts, continuous rocky coverage (`island.js` L129 heightfield-only today).  
3. AG “geology” is **authored diorama primitives**, not continuous geology. Do not sell AG as solving Windward’s permanent rocky bed mandate.  
4. **Hard ban:** AG must **never** justify smooth/flat/featureless seafloor fallbacks.  
5. Only **investigate → reimplement** **localized** SDF/SN pockets (grotto, overhang, tunnel) with explicit **m³ / MB / bake-ms budgets** + H+I + CEO before code.

**Recommendation:** A1 **reject**; A2 **investigate→reimplement** (budgeted pockets only); A3 hand mesa API **reject**.

---

## 3. Technique B — Vegetation

| Piece | AG where |
| --- | --- |
| Cells | `math.js` L55 `CELLS=16`, `CELLW=24` |
| Thin | `quality.js` `THIN=1<<LV`; stems (`type===1`) kept (`world.js` L94) |
| Pack | `world.js` L326–340 — 36 B/leaf; `bigF` far decimation |
| Draw | `main.js` `drawCells` L398–424; strip LOD L475–479 |

**Windward:** cell-sort **already adapted**. Remaining: structure-preserving thin for density without hurting #163 grown anatomy; optional compact layout **investigate**.  
**Reject** AG kelp/plant visual language / leaf-strip forest bar (Independent B F7).

---

## 4. Technique C — Performance

| Piece | AG where |
| --- | --- |
| Timestamps | `main.js` L23–24, L372–388 — 2-query set, 6-slot async readback |
| Adaptive | L531–551 — GPU ms band **9.8–13.6** (target ~11.7); else FPS heuristics; order **pixels → draw distance (`det`)** |
| Persist | `quality.js` `abyssal = level,pixels,detail` |
| Loss | L27–31 — bump LV + **`location.reload()`**; Low → dead UI |

**Windward deltas:** timestamps + `dynScale` exist; open items are GPU-ms-driven dual levers, persist settled scale, crash-flag demote.  
**Reject** AG reload-as-primary recovery (prefer in-session; Independent B F10).  
**Perf claims:** AG README fps numbers are **unverified here**; no SwiftShader-as-GPU; no invented parity tables (F8).

---

## 5. Technique D — Audio

AG: fixed graph + **10 Hz** `setInterval` (`audio.js` L67); brown noise, D-major pad, chimes, whales; rush from swim speed.  
**Reject** musical/content clone — Windward ecological soundscape is the higher bar (F6).  
**Adapt** only schedule-off-hot-path / rush-depth coupling **where gaps remain** (much already tagged Abyssal in Windward).

---

## 6. Technique E — Startup

AG stages full world before Dive; blurred menu scene is mainly **dyn warm-up**, not true progressive populate (Independent B F9).  
**Do not** “adopt AG startup” verbatim.  
**Reimplement** better progressive populate (coast/ocean first → near instances → far) for ME-P1-03. Loading-bar polish = minor **adapt**.

---

## 7. Technique F — UW graphics

| AG | Where | vs Windward |
| --- | --- | --- |
| `caus()` sine web | `shaders.js` `W_WATER` L161–189; `caus`/`caus2` L244–256 | **Reject** as replacement — Windward FFT `uwCaustic` is the product path |
| Fog `fogIn` | L210–268 | Tiny constant **investigate** only; no optics fork |
| Half-res shafts + depth blur | `W_RAYS` / `W_RBLUR` L685–738 | **Adapt carefully** — structure only; feed FFT/caustic/shadow already in Windward |
| Below-surface water plate | `W_SURF` L581–620 | **Reject** — **no second water system** (CEO) |

---

## 8. Cross-cutting costs

| Topic | Fact |
| --- | --- |
| Density RAM | **80 MiB** f32 grid (not ~6.5 MiB — corrected per Independent B) |
| Gen peak | ~300 MB CPU then freed after GPU upload |
| Ship size | ~96 KiB focused demo vs Windward living-world + AEI budgets |
| Scope | Underwater sandbox vs island + FFT ocean + ecology |

---

## 9. Agent B checklist response

| # | Requirement | Addressed |
| --- | --- | --- |
| 1 | No `source/` imports / no Pages | This PR docs-only |
| 2 | Honest dispositions | Matrix aligned reject/investigate/adapt |
| 3 | Heightfield default + localized SN + scale math | §2 — 80 MiB / ~384 m |
| 4 | Ban smooth seafloor from AG | §2 hard ban |
| 5 | Reject AG caustics replacement; name FFT | §7 |
| 6 | Credit already-in-Windward | §0 |
| 7 | Unverified / headless vs real-GPU | §4 + PERFORMANCE_COMPARISON |
| 8 | Protect audio identity | §5 |
| 9 | Provenance MIT Dendura + idea vs lift | THIRD_PARTY_CODE_PROVENANCE.md |
| 10 | H+I + CEO before substantial code | Header + matrix |
| 11 | Secondary to #162 / #163 | Header |

---

## 10. PR scope

**Does:** File-accurate AG map; corrected costs; Windward delta credit; hard rejects.  
**Does not:** Import AG; change product code; Pages; claim verified superiority without real-GPU evidence.
