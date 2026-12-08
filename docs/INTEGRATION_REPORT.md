# Abyssal Garden Integration Report (draft)

**Status:** planning stub — **zero AG source files copied into Windward `source/`.** Docs-only research PR.  
Revised for Independent B: reject wholesale SN seabed; no second water; credit Windward deltas.  
Related: [`ADOPTION_MATRIX.md`](ADOPTION_MATRIX.md) · [`THIRD_PARTY_CODE_PROVENANCE.md`](THIRD_PARTY_CODE_PROVENANCE.md) · review `internal/abyssal-garden-review-b.md`.

---

## 1. Integration policy

| Rule | Implication |
| --- | --- |
| Adapt, don’t clone | Reimplement patterns; no drop-in AG modules |
| **Reject wholesale Surface Nets seabed** | Heightfield default; SN only as budgeted local pockets if ever |
| **No second water system** | UW ideas bind to existing FFT ocean / `underwater.js` |
| No smooth seafloor | AG never excuses flat beds |
| Prefer in-session device recovery | Do not adopt AG reload-as-primary |
| Product first | #162 / #163 (CEO AWC) outrank AG implementation |
| H+I + CEO | Before substantial code |

---

## 2. Already integrated (idea-level) — credit Windward deltas

| Pattern | Location | Notes |
| --- | --- | --- |
| Spatial cell-sort | `world-gen.js` | Explicit AG credit in comment |
| Timestamp ring | `app.js` | AG-commented; `perf-drain.js` honesty layer |
| `dynScale` | `app.js` / `scale.js` | FPS/pace; persist+GPU-ms band still open |
| UW rush / bubbles | `audio.js` / `app.js` | Tagged Abyssal; ecological graph otherwise Windward |
| Bench style | `bench.js` | MIT-inspired |

See provenance §2 for the durable list.

---

## 3. Candidate sequence (only if CEO green-lights later)

| Phase | Matrix IDs | Modules | Exit |
| --- | --- | --- | --- |
| P0 docs | — | `docs/*` (this PR) | B checklist + accuracy QA |
| P1 perf deltas | C1–C2 | `scale.js`, `app.js`, `perf-drain.js` | Real-GPU A/B; no reload-primary |
| P2 veg thin/pack | B1, B3 (±B2) | Scatter / UW | #163 bar intact |
| P3 shaft structure | F3 | UW post | FFT coupling preserved |
| P4 cave pocket | A2 | Isolated module | Coverage tests; **no** global SN |
| Stay rejected | A1, A3, B4, C4-primary, D2, F1, F4, P2 | — | — |

---

## 4. Non-goals

- Import AG `index.html` / shaders into Windward.  
- Match AG grotto/ship/whale dressing.  
- Replace procedural audio identity.  
- Pages from research track.  
- Wholesale SN seabed.

---

## 5. Risks

| Risk | Mitigation |
| --- | --- |
| 80 MiB×N density at island scale | Localized pockets only; hard MB caps |
| Visual clone | Adapt control-plane ideas only |
| SwiftShader “wins” | Label headless; discrete GPU for claims |
| Starving #162/#163 (CEO AWC) | CEO secondary-track rule |
| License miss | Provenance + NOTICE on any lift |

---

## 6. Change log

| Date (America/New_York) | Event |
| --- | --- |
| 2026-12-07 | Draft opened — Agent A docs-only |
| 2026-12-07 | Revised for Independent B — SN reject, no second water, Windward delta credit, 80 MiB density correction |
