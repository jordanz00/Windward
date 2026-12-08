# Abyssal Garden → Windward Adoption Matrix (draft)

**Status:** research draft (Agent A), revised against Independent Challenger B (`internal/abyssal-garden-review-b.md`).  
**Not approvals.** Substantial code adoption → **H+I + CEO**.  
**Policy:** adapt into Windward architecture; **reject** wholesale Surface Nets seabed; **no second water system**; **no smooth seafloor** justified by AG.  
**Priority:** secondary to product #162 seafloor / #163 forest (**CEO AWC**, not HOLD/RETURN).  
**Detail:** [`ABYSSAL_GARDEN_TECHNICAL_REVIEW.md`](ABYSSAL_GARDEN_TECHNICAL_REVIEW.md) · provenance: [`THIRD_PARTY_CODE_PROVENANCE.md`](THIRD_PARTY_CODE_PROVENANCE.md).

Legend: **adopt** · **adapt** · **reimplement** · **reject** · **investigate**.

| ID | Technique | Verdict | Justification | Windward touchpoints | Already in Windward? | Evidence before code |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | Full-world density + Surface Nets seabed | **reject** | Wrong scale (~384 m / **80 MiB** density + ~300 MB gen); authored diorama; hostile to streaming heightfields | `island.js` | Heightfield default | — |
| A2 | Localized SDF/SN caves/overhangs/arches | **investigate** → **reimplement** | Only topology heightfields cannot express; budgeted m³/MB/bake-ms; never smooth rest of bed | Future pocket module only | No | Real-GPU + coverage tests + H+I + CEO |
| A3 | Hand `MESAS`/`ARCHES`/`HOLES` as geology API | **reject** | Set dressing for six viewpoints, not continuous geology | — | — | — |
| A4 | Speck connectivity cleanup (if A2) | **adapt** (with A2) | Avoids SN floaters | Cave post | — | With A2 |
| B1 | XZ cells + merged draw runs | **adapt** | Harden gaps vs AG `drawCells` | `world-gen.js` Scatter | **Yes** (cell-sort idea) | Real-GPU cull cost |
| B2 | Compact instance layouts (e.g. 36 B leaf) | **investigate** | Measure vs Scatter stride before churn | UW/forest scatter | Partial (12-float instances) | Size + ms |
| B3 | Structure-/stem-preserving quality thin | **adapt** | Density vs silhouette; must not replace #163 grown anatomy | Forest + UW | Partial LOD cuts | Visual QA under Low |
| B4 | AG kelp/plant visual language | **reject** | Not Windward identity | — | — | — |
| C1 | GPU timestamps + async readback ring | **adapt** | Improve **use** for bottleneck-aware control | `app.js`, `perf-drain.js` | **Yes** (AG-commented) | Real-GPU; no SwiftShader-as-GPU |
| C2 | Adaptive pixels then draw-distance; persist | **adapt** | Deltas: GPU-ms band + persist settled scale/det | `scale.js`, `dynScale` | **Partial** (FPS/`dynScale`; weak persist) | A/B on discrete GPU |
| C3 | Low/Med/High rebuild policy (thin/shadow cuts) | **adapt** (policy) | Align presets; avoid reload-only recovery | `detectQuality` | **Yes** presets | — |
| C4 | Device-loss → full reload lower quality | **reject** as primary | Prefer in-session recovery; optional crash-flag demote OK | `onDeviceLost`, wgsl-gate | **Yes** recovery path | Keep smoke green |
| D1 | Fixed graph + ~10 Hz off-render schedule | **adapt** | Pattern only; verify/close gaps | `audio.js` | Largely decoupled beds | CPU profile if hot |
| D2 | AG pad/chime/whale soundscape | **reject** | Ecological identity wins | — | — | — |
| D3 | Swim-speed rush / bubble bursts | **adapt** | Close gaps only | `audio.js`, `app.js` | **Yes** (tagged Abyssal) | — |
| E1 | Loading stages + bar | **adapt** | UX polish | Boot UI | Partial | — |
| E2 | Blurred full scene behind menu (dyn warm-up) | **investigate** | Secondary to true progressive populate | Boot | No | Startup timeline |
| E3 | Progressive world populate (near-first) | **reimplement** | Better than AG; ME-P1-03 | `app.js` boot | Partial deferral | Honest first frame |
| F1 | AG `caus()` caustics as UW light | **reject** | Inferior to FFT `uwCaustic`; no second water | `underwater.js` | FFT path wins | — |
| F2 | AG fog/absorption model | **reject** / tiny **investigate** constants | Do not fork water optics | `applyFog` | FFT fog exists | Stills if constants tried |
| F3 | Half-res shafts + depth-aware blur | **adapt** carefully | Structure only; bind to existing FFT/caustic/shadow | `uwGodRays` / post | God rays exist | Real-GPU ms + look |
| F4 | Second / replacement water system | **reject** | Explicit CEO ban | `ocean.js` | FFT ocean identity | — |
| P1 | Single-file / zero per-frame alloc ethos | **adapt** (discipline) | Already Windward ethos | build + runtime | **Yes** | AEI budgets |
| P2 | Blind import AG modules into `source/` | **reject** | Docs/research track only | — | — | H+I+CEO if ever lifted |

## Process gates

1. Accuracy QA (incl. Independent B checklist) before AWC.  
2. Code PRs: H+I + CEO; provenance row; AEI evidence for verified claims.  
3. Do not starve #162 / #163 (CEO AWC) for AG implementation.
