# Seafloor Validation

Companion to Natural Systems Phase 3 + [`docs/natural-systems-baseline.md`](natural-systems-baseline.md).  
Permanent requirement: continuous rocky underwater terrain (shallow → abyss). Visual look remains **UNVERIFIED** without Mac / discrete GPU.

## Tip status (Natural Systems Phase 3)

| Check | Result | Evidence |
| --- | --- | --- |
| Continuous rocky heightfield | **PASS (CPU)** | Coverage grids 40/20/**10** m: 0 flat cells; needs 0.65 / 0.75 / 0.90 |
| Mid-shelf terraces | **PASS (CPU)** | Authored benches + risers; gate flats≥4 steps≥2 (ambient-blend depths, not absolute Y locks) |
| Sand classes | **PASS (CPU)** | Lagoon + channel softer than open rock, non-planar |
| Rim continuity | **PASS (CPU residual)** | Gate ring + dense 144-angle: avg &lt; 3.0; max &lt; 7.5 (was ~8.5) |
| Skirt density | **PASS** | `annulusMesh(160, 84, …)` |
| CPU rock twin | **PASS** | `seaFloorRock` ≡ `seaFloorRockProcCPU` Δ=0 |
| WGSL numeric GPU↔CPU rock | **UNVERIFIED** | Structural / octave string mirror only |
| Mac / discrete-GPU geology look | **UNVERIFIED** | SwiftShader ≠ visual PASS |
| Shading ≠ geology | Kept separate | `uwSeabedShade` is not height proof |

## Historical Stage 1 note

Tip `6946a0a` (pre-#162) is **FAIL** vs the permanent rocky requirement — kept as lineage only. Do not treat that table as current tip status.

## Manual GPU checklist (Jordan)

- [ ] Lagoon / reef / terrace / mid-shelf / trench / abyss from multiple bearings  
- [ ] Terrace flats + risers readable in dive stills  
- [ ] No featureless plains between authored macros  
- [ ] Distant skirt still reads rocky at lower density  
- [ ] Sand only where documented  

Implementer must **not** self-sign Mac GPU acceptance.
