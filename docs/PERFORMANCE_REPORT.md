# Performance Report (Stage 1 stub)

Companion to [`WINDWARD_MASTER_AUDIT.md`](WINDWARD_MASTER_AUDIT.md) and root `WINDWARD_PERFORMANCE.md`.  
Efficiency scorecard detail: [`MAXIMUM_EFFICIENCY_AUDIT.md`](MAXIMUM_EFFICIENCY_AUDIT.md) (**PR #160** at Stage 1 time).

**Label:** every runtime number below is **SwiftShader / software** unless a later pass records a physical GPU host. **No invented discrete-GPU ms.**

## Tip fingerprint (docs lane measurement)

| Field | Value |
| --- | --- |
| Commit | `6946a0ad74b69ba91aeccb80fff813917f1c4c33` |
| Page SHA-256 | `e480fbeabd2f17b44b6ef00477c2b7f88c73d82a43a23ce604512d4d0ffd8775` |
| Build id | `2c8f3bab55dad6c2` |
| `criticalGzip` | **240.2 KiB** / 250 target (**WARN**) |
| Health | **24/24** |

## Software baselines (sibling / historical — not re-invented)

| Signal | Source | Notes |
| --- | --- | --- |
| Ready ~5.2–5.6 s | Historical Stage 13 / PEA / TD on SwiftShader | Tip not re-benched in master-audit docs PR |
| Draws/frame ~385 (med) | #160 worker `perf-bench` headless-read on tip | Count only |
| GPU timestamp ms | Unavailable on software | **Unmeasured on real GPU** |
| Heights+planting ~1.0–1.9 s | TD-07 / Stage 13 software | Main thread |

## Real-GPU matrix (empty until filled)

| Preset | Host | Pass map | Frame GPU ms | Evidence path | Date |
| --- | --- | --- | --- | --- | --- |
| low | — | — | **Unmeasured** | — | — |
| med | — | — | **Unmeasured** | — | — |
| high | — | — | **Unmeasured** | — | — |

Acceptance for claiming a perf win: same preset, physical GPU, before/after, immutable evidence; SwiftShader labeled separately.

## Open levers (cite existing IDs — do not duplicate)

- Honest deferral / criticalGzip: `ME-P1-03`, `ME-P1-04`, `ER-P0-05`, `WMA-P1/P2`  
- Real-GPU matrix: `ER-P1-01`, `ME-P1-02`, `WMA-P0`  
- Boot compile: `TD-02`, `TD-12`, `ER-P2-02` — after real-GPU  
- Draw batching: `ME-A-04` / `ME-P2-02` — without dropping living content  
