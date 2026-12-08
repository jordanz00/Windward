# Performance Comparison — Abyssal Garden vs Windward (draft)

**Status:** research draft. **No head-to-head real-GPU numbers in this PR.**  
AG README fps claims = **upstream marketing / unverified here**. Windward claims need AEI evidence + **discrete GPU** (SwiftShader ≠ GPU; timestamps may be 0).  
Revised for Independent B F8.

Related: [`ABYSSAL_GARDEN_TECHNICAL_REVIEW.md`](ABYSSAL_GARDEN_TECHNICAL_REVIEW.md) · [`ADOPTION_MATRIX.md`](ADOPTION_MATRIX.md).

---

## 1. What each optimizes

| | Abyssal Garden | Windward |
| --- | --- | --- |
| Domain | Underwater diorama ~384 m XZ | Island + shore + FFT ocean + UW + ecology (~±550 m+) |
| Artifact | ~96 KiB single HTML | Modular `source/` → HTML + AEI size tiers |
| Terrain cost | **80 MiB** f32 density + CPU SN + ~300 MB gen peak | Heightfield fill + planted rocks (streamable class) |
| Load levers | `pix` then `det`; GPU-ms band when timestamps work | `dynScale` + pace (`scale.js`); presets |
| Timing | Optional timestamps → adaptive | Timestamps + `perf-drain` (null ≠ 0 ms); scale still FPS-heavy |

---

## 2. AG-reported figures (unverified)

| Claim | Label |
| --- | --- |
| ~180 fps @ 2560×1440 on RTX 5070 Ti | Unverified (README) |
| ~20 fps phone Low @ ~670×372 | Unverified (README) |
| ~2 M kelp leaves High | Unverified claim / design target |

**Do not** cite as Windward competitive wins or AEI evidence.

---

## 3. Structural costs (code-derived)

### AG

| Center | Mechanism | Magnitude |
| --- | --- | --- |
| Density | `512×80×512` f32 | **80 MiB** (+ GPU staging/readback) |
| Gen CPU | SN + instances pre-upload | ~300 MB then freed |
| Shadows | 4096² / 2048² | Large depth |
| Shafts | Half-res, 34 or 12 steps | Fill |
| Adaptive | Target ~11.7 ms GPU; persist `LV,pix,det` | Control-plane interest |

### Windward

| Center | Mechanism | Notes |
| --- | --- | --- |
| FFT ocean | `ocean.js` | Identity — not replaced |
| Heightfield | `island.js` | Default geology |
| Scatter cells | `world-gen.js` | AG idea already adapted |
| `dynScale` | `app.js` / `scale.js` | Open: GPU-ms band + persist |
| UW FFT caustics | `underwater.js` | Superior class to AG `caus()` |

---

## 4. Qualitative comparison

| Dimension | AG edge | Windward edge | Fair test |
| --- | --- | --- | --- |
| True caves/overhangs | Local SN/SDF class | — | Budgeted pocket prototype |
| Island/open bed | — | Heightfield + coverage mandate | Seafloor suite |
| Ocean / caustics | Cheap tex | FFT spectral lens | Not same feature |
| Adaptive control | GPU-ms + persist pix/det | Pass shedding + presets | Flagged A/B on real GPU |
| Audio | Tiny 10 Hz demo graph | Ecological identity | Profile only |

---

## 5. Measurement plan (future — not run here)

1. Log Windward pass ms vs `dynScale` decisions (discrete GPU).  
2. Experimental GPU-ms → scale/draw-distance; label headless separately.  
3. Geology microbench: small SN pocket vs heightfield+scatter same brief.  
4. Structure-preserving thin vs current Low — instances, ms, #163 visual bar.  
5. Store under `AEI/evidence/` with `schemaVersion`; no self-approval.

---

## 6. Open gaps

- No Agent-A real-GPU capture of AG live demo.  
- No same-hardware Windward vs AG session.  
- Draft until §5 produces numbers.
