# Architecture Decisions (Stage 1 ADR stubs)

Companion to [`WINDWARD_MASTER_AUDIT.md`](WINDWARD_MASTER_AUDIT.md) and [`LIVING_WORLD_ARCHITECTURE.md`](LIVING_WORLD_ARCHITECTURE.md).

Status key: `accepted` · `proposed` · `superseded`

---

### ADR-001 — Single-file standalone HTML pack

| | |
| --- | --- |
| Status | `accepted` |
| Context | Showcase must load as one artifact with zero runtime npm deps. |
| Decision | `source/build.mjs` packs modular `source/*.js` → `index.html` (critical inline + deferred text/plain chunks). |
| Consequences | Size budget is first-class; false deferral games the metric (`WMA-P2`). |

### ADR-002 — One environmental simulation writer

| | |
| --- | --- |
| Status | `accepted` (P0 landed #159) |
| Context | Living-world coherence; avoid dual rain/gust clocks. |
| Decision | `env.js` writes; `env-sim.js` exposes named reads; consumers (audio, birds, …) use hooks. |
| Consequences | New features must not invent parallel `WEATHER` tables. |

### ADR-003 — No wholesale engine rewrite

| | |
| --- | --- |
| Status | `accepted` (standing) |
| Context | Strong procedural WebGPU foundation; parallel full rewrites destroy reviewability. |
| Decision | Staged measured seams; exclusive lane ownership; Cursor implements, adversarial review separate. |
| Consequences | Stale ocean PRs must park (`WMA-P5`); seafloor/efficiency/docs lanes stay file-set exclusive. |

### ADR-004 — Permanent rocky seafloor is geometry, not props

| | |
| --- | --- |
| Status | `proposed` → product law (requirement active; implementation incomplete) |
| Context | Ultimate realism forbids rocks-on-plane and flat fallbacks. |
| Decision | Multi-scale heightfield (+ twins + coverage gates) is the acceptance path; shading/instances are secondary. |
| Consequences | Tip **fails** validation today ([`SEAFLOOR_VALIDATION.md`](SEAFLOOR_VALIDATION.md)). |

### ADR-005 — Three efficiency scorecards; no fidelity cuts

| | |
| --- | --- |
| Status | `accepted` (directive); detail in ME audit |
| Context | Max efficiency + max fidelity together. |
| Decision | Code / runtime / fidelity scorecards must all hold; algorithm before quality cuts. |
| Consequences | See [`MAXIMUM_EFFICIENCY_AUDIT.md`](MAXIMUM_EFFICIENCY_AUDIT.md) (`ME-*` IDs). |

### ADR-006 — Headless ≠ acceptance

| | |
| --- | --- |
| Status | `accepted` |
| Context | SwiftShader proves compile/load/CPU locks only. |
| Decision | Visual/audio/perf claims require physical GPU and/or listen evidence; AEI independent review for verified improvements. |
| Consequences | Master audit and PEA are not self-approval. |
