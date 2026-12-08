# Photorealism Phase 1 — Material library

| | |
| --- | --- |
| Program | Photorealism Pipeline V1 |
| Phase | **1 — Unified PBR material pipeline + presets** |
| Tip basis | Origin `main` after P0-A/B/C (`2161c60` lineage) |
| Authorship | Look-space RGB — **NOT** calibrated linear reflectance / `baseColor` |
| Visual | **UNVERIFIED** (SwiftShader ≠ visual PASS; Mac eye-check still welcome) |

## Contract

Windward Phase 1 is a **dielectric Material convention**, not a metal/rough texture stack.

- Shared WGSL `Material { albedo, leaf, gloss, wet }`
- Drivers map through P0-A helpers: `dielectricRough` / `dielectricF0` / `lookAlbedo`
- Surface response assembled by `evalBRDF` (wrap-Lambert irradiance × `(1−F)` + GGX `microSpec` + leaf transmission)
- Entry points: `shade()` → Material + `evalBRDF`; `shadeMaterial()` for presets
- **No** metallic workflow, clearcoat, anisotropy, ORM atlas, or downloaded texture packs
- `Frame.mat` remains **water optics only** (rough / refl / refr / alpha) — not surface presets

## Presets (`source/shaders.js`)

| Preset | Surfaces | Drivers |
| --- | --- | --- |
| `matPresetSand` | Beach / dune | `leaf=0`, gloss from tide/film, `wet=sat(gloss)` |
| `matPresetWetSand` | Explicit wet sand | gloss `0.55`, wet `0.85` |
| `matPresetRock` | Dry rock / talus | gloss from caller |
| `matPresetCliff` | Steep faces | gloss `0.04` floor |
| `matPresetLeaf` | Broadleaf / frond starting point | leaf ≥ `0.78`, gloss `0` |
| `matPresetBark` | Trunk / wood | gloss `0.02` |
| `matPresetGrass` | Blades / weed | leaf from blade height |
| `matPresetCoral` | Reef mesh kind 8 | gloss + light wet |
| `matPresetSeabed` | UW substrate | maps `uwSeabedShade.rough` → gloss/wet |

Mesh path preserves authored leaf/gloss amounts (kinds 2/3 do **not** clamp leaf through `matPresetLeaf`). Terrain / grass / seabed use named presets.

## Out of scope (later phases)

- Procedural albedo/rough/normal texture functions (Phase 2)
- Photoreal materials claims without real discrete-GPU stills
- Engine rewrite; FFT ocean / FLIP / single-HTML / deterministic gen remain fixed

## Tests

- `source/material-check.mjs` — Material / `evalBRDF` / preset / F0 energy locks
- Existing `light-check.mjs` P0-A dielectric + look-space locks still apply
