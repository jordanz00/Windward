# Visual Regression

**Phase 1 authority:** [`visual-qa-manifest.md`](visual-qa-manifest.md) + [`source/visual-qa-manifest.json`](../source/visual-qa-manifest.json).

Automated gates prove syntax, WGSL compile, smoke load, and selected CPU locks. They do **not** prove the picture looks right. SwiftShader is never visual acceptance.

## What exists today

| Check | Covers | Does not cover |
| --- | --- | --- |
| `wgsl-gate` | Compile + `playing:true` + device-loss smoke | Look / lighting / seafloor character |
| `underwater-check` | Caustic / cobble / fog-tile math locks | Continuous rocky bed look |
| `terrain-zone-check` | Height locks at sampled points | Open-floor flatness failure |
| `world-gen-check` | Mesh fingerprints | Forest density / leaf haze on GPU |
| `view-check` | Waterline / occlusion geometry | Rendered frames |
| `sky-check` / `light-check` / `ocean-optics-check` | Physics mirrors | Storm volume / water LOD eye-check |
| `visual-qa-capture.mjs` | Deterministic still capture + adapter/commit meta | Visual PASS (human / Mac only) |

## Natural Systems eye-check IDs

| Suite | IDs | Manifest |
| --- | --- | --- |
| Places 1–8 | NS-P01…P08 | `visual-qa-manifest.md` |
| Forest | NS-F01…F04 | Phase 2 grades these |
| Seafloor | NS-S01…S06 | Phase 3 grades these; maps to VR-01 |

## Legacy eye-check backlog (Jordan GPU)

| ID | Subject | Tip note |
| --- | --- | --- |
| VR-01 | Permanent rocky seafloor continuity | Use NS-S01…S06; still **UNVERIFIED** until Mac stills |
| VR-02 | Foliage haze / geometric cutouts (#152) | Landed; Mac eye-check still welcome |
| VR-03 | Thunderstorm volume (#157) | Landed; GPU review open |
| VR-04 | Water LOD soft fades | Landed; approach-from-altitude check |
| VR-05 | Overlook cabin walkthrough | On main; Mac walkthrough open |

## Policy

- Human review first; **no auto-pass on pixel delta alone**.
- Store evidence under `media/visual-qa/<runId>/` — immutable; no overwrite (AEI).
- Labels: PASS / CONDITIONAL / RETURN / **UNVERIFIED**.
