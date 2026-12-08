# Natural Systems Phase 5 — Performance baseline

**Tip (Origin `main` at bench):** `7d765792283e30a91b240e3858ef7a4b326221a4`  
**Product `index.html` SHA-256:** `3faaaf7533f865a50703f743a8afe0b0fb398de0c754446bbad41fe01c651f74`  
**Build id:** `774e83647edec5e4`  
**Recorded:** 2026-12-08 10:41 AM America/New_York (`2026-12-08T15:41:56.516Z`)  
**Harness:** `node source/perf-bench.mjs --presets low,med,high --frames 20 --mode headless-read --save`  
**Immutable artifact:** [`docs/artifacts/perf-bench-7d76579-headless-read.json`](artifacts/perf-bench-7d76579-headless-read.json) (SHA-256 `328b4cd3f1e07f06a27b44875b938b2a7c7e9300bbad4edf0e9d4c33012e043a`)  
**Look / real-GPU frame time:** **UNVERIFIED / unmeasured**

This document is the Phase 5 (WSR-222) tip fingerprint. It does **not** invent discrete-GPU milliseconds from SwiftShader. Historical Stage tables in [`WINDWARD_PERFORMANCE.md`](../WINDWARD_PERFORMANCE.md) remain archive context; **this tip table is authoritative for Natural Systems Phase 5**.

---

## Adapter (what the numbers mean)

| Mode | Flag | What it measures | What it does **not** measure |
| --- | --- | --- | --- |
| Software / CI-class | `--mode headless-read` (`?read&rf=9999&dyn=0`) | Startup phases, CPU encode/sim/cull, draw/pass/dispatch counts, resource bytes, JS heap, external-net hygiene, rAF submit cadence | Real GPU frame time, shader ALU/bandwidth, visual quality |
| Real GPU (owner machine) | `--mode perf` (`?perf&dyn=0`) | Same plus queue-drain / timestamp-query when the adapter resolves them | Still not a visual PASS without Mac/discrete review |

SwiftShader is labeled `[SOFTWARE]` in the artifact. Submit-interval ≈16.7 ms is the offscreen rAF cadence under `?read`, **not** a paint FPS claim.

---

## Budget honesty (same tip, `budget-gate`)

| Metric | Bytes | KiB | Tier |
| --- | ---: | ---: | --- |
| pageGzip | 286122 | 279.4 | OK (target 400) |
| pageBrotli | 240383 | 234.7 | OK (target 350) |
| criticalGzip | 251473 | 245.6 | **WARN** (warn 220 / target 250 / cap 1024) |

No budget caps were raised. Living content was not cut to chase gzip/FPS.

---

## Software matrix (this tip) — headless Chrome + SwiftShader

Renderer: `google / swiftshader` · `softwareRenderer: true` · GPU timestamp: unresolved · drain: n/a · systems 5/5 · `extNet=0` · console errors 0.

| Metric | `low` | `med` | `high` |
| --- | ---: | ---: | ---: |
| Viewport | 921×518 | 1152×648 | 1280×720 |
| Env ready (ms) | 7356 | 7377 | 6711 |
| Pipelines compiled (ms) | 7322 | 7315 | 6665 |
| First frame (ms) | 7331 | 7329 | 6674 |
| Submit interval avg / p95 (ms) | 16.8 / 21.1 | 16.7 / 20.0 | 16.7 / 21.2 |
| CPU frame avg / p95 (ms) | 1.07 / 2.6 | 1.48 / 2.6 | 2.16 / 5.6 |
| CPU sim / encode avg (ms) | 0.39 / 0.33 | 0.52 / 0.29 | 0.72 / 0.59 |
| Draws / frame avg (min..max) | 441.1 (440..449) | 506.6 (503..514) | 504.1 (419..514) |
| Render passes avg (min..max) | 11.5 (11..13) | 11.5 (11..13) | 11.5 (11..13) |
| Compute passes / dispatches | 3 / 29 | 3 / 31 | 3 / 33 |
| Render / compute pipelines | 24 / 21 | 24 / 21 | 23 / 21 |
| GPU buffers (count / MiB) | 138 / 53.9 | 138 / 57.2 | 138 / 63.5 |

`high` draw min 419 reflects deferred compile overlap inside the 20-frame sample window (same class of behavior as historical Stage notes) — not a content cut.

---

## Real-GPU matrix (slots — unmeasured)

Fill only with `--mode perf` on a named host. Do not copy SwiftShader rows here.

| Host / GPU | Preset | Ready ms | GPU ts avg | Drain state | Notes | Date |
| --- | --- | ---: | ---: | --- | --- | --- |
| _pending Mac / discrete_ | low | — | — | — | UNVERIFIED | — |
| _pending Mac / discrete_ | med | — | — | — | UNVERIFIED | — |
| _pending Mac / discrete_ | high | — | — | — | UNVERIFIED | — |

---

## Claimed wins this phase

**None.** Phase 5 lands the tip re-bench + adapter documentation only. No `perf-drain` / cull / deferral code change claimed without a paired before/after on the same preset/host.

---

## Reproduce

```bash
node source/perf-bench.mjs --presets low,med,high --frames 20 --mode headless-read --save
# compare against docs/artifacts/perf-bench-7d76579-headless-read.json
node source/budget-gate.mjs
node source/health-gate.mjs
```

Tracked: WSR-222 / WSR-215.
