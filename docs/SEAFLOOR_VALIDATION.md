# Seafloor Validation

Companion to Natural Systems Phase 3 + dynamic rocky / organic sand seafloor pass + [`docs/natural-systems-baseline.md`](natural-systems-baseline.md).  
Permanent requirement: continuous rocky underwater terrain **and** organic sand/sediment beauty (shallow → abyss, entire world). Visual look remains **UNVERIFIED** without Mac / discrete GPU.

## Tip status (dynamic rocky + organic sand)

| Check | Result | Evidence |
| --- | --- | --- |
| Continuous rocky heightfield | **PASS (CPU)** | Coverage grids 40/20/10/**5** m: 0 flat cells; needs 0.65 / 0.75 / 0.90 |
| Full-world far annulus | **PASS (CPU)** | `seaBedProcCPU` ring 600–1400 m / 24 angles: 0 flat |
| Soft-cancel sites | **PASS (CPU)** | Prior soft spots keep submerged relief ≥ need |
| Organic sand provinces | **PASS (CPU)** | `seaFloorSediment` basins worldwide; sand ripples active; sedMean mid-band |
| Mid-shelf terraces | **PASS (CPU)** | Authored benches + risers; gate flats≥4 steps≥2 |
| Sand classes | **PASS (CPU)** | Lagoon + channel softer than open rock, non-planar |
| Rim continuity | **PASS (CPU residual)** | Gate ring + dense 144-angle: avg &lt; 3.0; max &lt; 7.5 |
| Skirt density | **PASS** | `annulusMesh(160, 84, …)` |
| CPU geology twins | **PASS** | `seaFloorRock` / `Sediment` / `Geology` ≡ ProcCPU Δ=0 |
| Dynamic geology | **PASS (CPU)** | Fault/block rock + sediment provinces + sand ripples (not harsh rubble-only) |
| Shading sediment provinces | **PASS (source)** | `uwSeabedShade` `sedProv` first-class sand/silt basins |
| WGSL numeric GPU↔CPU rock | **UNVERIFIED** | Structural / octave string mirror only |
| Mac / discrete-GPU geology look | **UNVERIFIED** | SwiftShader ≠ visual PASS |
| Shading ≠ geology | Kept separate | Albedo biomes complement height; height is coverage proof |

## Scope boundaries

- **Touches:** `island.js` geology helpers + bed apply, `shaders.js` geology procs / `seaBedProc`, `app.js` CPU twins, `underwater.js` `uwSeabedShade` only (no flora), coverage + terrain-zone submerged locks, this doc.
- **Does not touch:** abyssal ferns / underwater flora placement, forest follow-up (`world-gen.js` planter / LOD), FFT ocean solver.
- Rocks-on-plane alone still does **not** count — geology is heightfield (+ organic sand transitions), not scatter props.
- Entire underwater world: field ±520 @ 5 m **and** far procedural bed 600–1400 m — not a local patch/rim/near-shore only.

## Historical Stage 1 note

Tip `6946a0a` (pre-#162) is **FAIL** vs the permanent rocky requirement — kept as lineage only. Do not treat that table as current tip status.

## Manual GPU checklist (Jordan)

- [ ] Lagoon / reef / terrace / mid-shelf / trench / abyss from multiple bearings  
- [ ] Organic sand beds + rock↔sand transitions (not noise rubble)  
- [ ] No featureless plains between authored macros  
- [ ] Distant skirt still reads rocky/sandy at lower density  
- [ ] Sand only where sediment provinces / lagoon / channel intend  

Implementer must **not** self-sign Mac GPU acceptance.
