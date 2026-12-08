# Living World Architecture

Jordan’s primary product objective (2026-12-07): **environmental realism as a fully procedural living-world simulator**.  
Directive: living-world realism supersedes isolated FX order where they conflict; engineering foundation still gates safe delivery. No downloaded models, textures, SFX, HDRIs, or remote env content. Ocean FFT identity and procedural audio identity are preserved.

This document is the architecture map for staged delivery. It is **not** a visual or Mac GPU sign-off.

---

## 1. Inventory (P0 inspect)

| System | Primary modules | Env coupling today |
| --- | --- | --- |
| Weather / TOD / lighting | `source/env.js` | Sole writer: `envStep`, `envSet`, cinematic pins. Opaque row `env.v[]`. |
| Named read hooks | `source/env-sim.js` | Named wind/rain/TOD/humidity/sea/sunY/tempC over the same `env` — no parallel weather. `schemaVersion: 2`. |
| Vegetation / trees | `source/world-gen.js`, plant paths in `app.js`, WGSL `windAt` / `plantLean` / `grassGust` in `shaders.js` | GPU reads trades + gust offsets from `envWrite`; CPU mirror `envWindAt` / `envCrownShift`. |
| Ocean / shore | `source/ocean.js`, `source/shore.js` | Sea amp scaled by `env.sea` (from trades + storm rain). FFT solver unchanged by this PR. |
| Atmosphere / storms | `source/sky.js`, storm paths in `shaders.js` | Cover, humid, rain, bolt state from `env` / `bolt*`. |
| Procedural audio | `source/audio.js`, `source/audio-mix.js` | Beds via `wwAudioMix`; fed from once-per-frame `envSimCapture` in `app.js`. |
| Wildlife | `source/birds.js`, `source/insects.js`, `source/fish.js`, `source/wildlife-core.js` | Rain shelter `wwWeatherDrop(sim.rain)`; birds/insects/fish **read `envSim` / `envSimWindAt`**. Habitat: `wwTreePerch` / `wwBeachFoot` / `wwBedClear` (no `shaders.js` ownership). |
| World-gen / scatter | `source/world-gen.js` + planting in `app.js` | Placement uses terrain/forest mask; wind exposure baked per instance. `buildHabitatPerches(trees, blooms)` feeds bird crown/bloom sites. |

**Rule:** one shared environmental simulation. Do not invent a second rain, gust, or clock for a feature lane.

---

## 2. Shared environmental simulation

```
                    env.js  (writers)
                       │
                       ▼
                 env object + env.v[]
                       │
                       ▼
              env-sim.js  (named readers)
                       │
        ┌──────────────┼──────────────┬──────────────┐
        ▼              ▼              ▼              ▼
   audio beds     birds/insects    GPU envWrite   future ecology
   (app.js)       (envSim.rain)    (uniforms)     (tempC/humid)
```

### Read surface (`envSim` / `envSimHooks()`)

| Field | Meaning | Source |
| --- | --- | --- |
| `hour` | Local time of day | `env.hour` |
| `wx` | Weather id | `env.wx` |
| `cover` | Cloud cover | `env.cover` |
| `rain` | Rain intensity 0..1 | `env.v[1]` |
| `mist` / `humid` / `wet` / `dew` / `haze` | Moisture & air | `env.*` |
| `windX` / `windZ` | Trade direction | `env.wx0` / `env.wz0` |
| `speed` / `gust` | Mean wind & gustiness | `env.speed` / `env.gust` |
| `sea` | Live sea scale | `env.sea` |
| `night` / `expo` / `gnd` | Lighting summaries | `env.*` |
| `sunY` | Sun elevation component | `env.sun[1]` |
| `tempC` | Derived tropical air °C | `envSimTempC()` from sun, rain, cover, night, wind, humid |

Spatial wind: `envSimWindAt(x, z)` ≡ `envWindAt` (same gust the foliage shader uses).

`schemaVersion: 2` — additive `sunY`. Prefer additive fields; bump only with a documented migration. Capture ≡ live is gated in `env-sim-check`.

---

## 3. Staged delivery (aligned to living-world directive)

| Phase | Focus | Notes |
| --- | --- | --- |
| **P0** | Preserve ocean/audio; inspect systems; **shared env-sim hooks**; wire ≥1 consumer; this architecture doc | This PR. No Mac self-sign-off. |
| **P1** | Trees/leaves/wind/floor + audio driven by sim; bird perch/fly/calls | Foliage haze (#152) still owns leaf artifact repair before new veg complexity. |
| **P2** | Insects / wildlife / fish / weather interactions | Extend consumers through `envSim`, not new weather tables. |
| **P3** | Ecology / seasons | Use `tempC`, humid, wet, TOD; still one writer (`env.js`). |
| **P4** | Polish / optimize | Measure; no fake multipliers; single-file HTML. |

Engineering modernization backlog (`docs/ENGINEERING_ROADMAP.md`) remains in force for CI, lifecycle, and anti-rewrite guards. Living-world work must not dual-rewrite ocean FFT or the procedural audio graph.

---

## 4. Acceptance for this foundation

1. `env-sim.js` is in the build manifest; critical path only, tiny.
2. No second `WEATHER` table or parallel rain/gust clock.
3. At least one runtime consumer reads named hooks (audio beds + bird flocks in P0).
4. `node source/env-sim-check.mjs` and `node source/health-gate.mjs` pass.
5. `node source/build.mjs` only (standalone HTML). Visual/Mac GPU: **unverified**.

---

## 5. Explicit non-goals (P0)

- No rewrite of `app.js` frame graph.
- No foliage haze “fix” (opacity/blur/stipple conceal) — that is #152.
- No storm volume redesign — #157 landed separately; GPU eye-check still Jordan’s.
- No external assets.
- No Pages deploy / merge from implementer.
