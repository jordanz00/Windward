# Visual Regression (Stage 1 stub)

Companion to [`WINDWARD_MASTER_AUDIT.md`](WINDWARD_MASTER_AUDIT.md).

**Rule:** automated gates prove syntax, WGSL compile, smoke load, and selected CPU locks. They do **not** prove the picture looks right. SwiftShader is never visual acceptance.

## What exists today

| Check | Covers | Does not cover |
| --- | --- | --- |
| `wgsl-gate` | Compile + `playing:true` + device-loss smoke | Look / lighting / seafloor character |
| `underwater-check` | Caustic / cobble / fog-tile math locks | Continuous rocky bed look |
| `terrain-zone-check` | Height locks at sampled points | Open-floor flatness failure |
| `world-gen-check` | Mesh fingerprints | Forest density / leaf haze on GPU |
| `view-check` | Waterline / occlusion geometry | Rendered frames |
| `sky-check` / `light-check` / `ocean-optics-check` | Physics mirrors | Storm volume / water LOD eye-check |

## Required eye-check backlog (Jordan GPU)

| ID | Subject | Tip note |
| --- | --- | --- |
| VR-01 | Permanent rocky seafloor continuity | Requirement **not met** on tip |
| VR-02 | Foliage haze / geometric cutouts (#152) | Landed; Mac eye-check still welcome |
| VR-03 | Thunderstorm volume (#157) | Landed; GPU review open |
| VR-04 | Water LOD soft fades | Landed; approach-from-altitude check |
| VR-05 | Overlook cabin walkthrough | On main; Mac walkthrough open |

## Future harness (not built)

- Still / short clip capture at named places (Keys 1–8 + dive coords)  
- Diff policy: human review first; no auto-pass on pixel delta alone  
- Store evidence under AEI rules (immutable; no overwrite)

Until that exists, mark visual claims **unverified**.
