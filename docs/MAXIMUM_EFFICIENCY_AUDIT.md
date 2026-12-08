# Maximum Efficiency, Maximum Fidelity — Phase 1 Audit

| | |
| --- | --- |
| Scope | Phase 1 codebase audit + baselines + ranked backlog (docs-first) |
| Tip audited | Origin `main` `6946a0ad74b69ba91aeccb80fff813917f1c4c33` (post #152 foliage + #159 env-sim) |
| Page SHA-256 | `e480fbeabd2f17b44b6ef00477c2b7f88c73d82a43a23ce604512d4d0ffd8775` (797,686 bytes) |
| Build id (FNV-1a) | `2c8f3bab55dad6c2` |
| Audit date | 2026-12-07 (America/New_York) |
| Auditor role | Efficiency / fidelity Phase 1 (implementer self-check; **not** independent AEI acceptance; **not** Mac / discrete-GPU sign-off) |
| Parent directives | Ultimate procedural island · max efficiency/fidelity · living-world ultimate realism |
| Companion | [`ENGINEERING_ROADMAP.md`](ENGINEERING_ROADMAP.md) (ER-\* + ME-\* IDs) · [`PRINCIPAL_ENGINEER_AUDIT.md`](PRINCIPAL_ENGINEER_AUDIT.md) · [`LIVING_WORLD_ARCHITECTURE.md`](LIVING_WORLD_ARCHITECTURE.md) |

**Governing rule.** Improve algorithms (cache, instance, schedule, reuse, honest deferral) — **never** lower poly counts, textures, env detail, sim sophistication, seafloor geology, trees, wildlife, or procedural audio to “win” a benchmark. Three scorecards must all improve or hold; one card must not hide regressions in another.

**Parallel lane.** Permanent rocky seafloor (WSR-203) owns heightfield / coverage / materials. This audit **does not** rewrite `island.js` bathymetry, `uwSeabedShade`, or `seaBedProc`. Prefer docs + gates; rebase if seafloor lands mid-flight.

---

## 1. Gates & baselines (this VM)

Environment: Node `v22.23.5` · Chrome `157.0.8103.50` · **SwiftShader** software WebGPU.

| Command | Result |
| --- | --- |
| `node source/build.mjs` | PASS; criticalGzip **240.2 KiB** / target 250 (**WARN**, +9.8 KiB headroom); pageGzip 274.0; pageBrotli 230.7 |
| `node source/health-gate.mjs` | PASS **24/24** |
| `node source/wgsl-gate.mjs` | STATIC OK; LOAD OK `playing:true`; thermal + device-loss smoke OK |
| `node source/perf-bench.mjs --presets med --frames 12 --mode headless-read` | PASS; software renderer; GPU timestamps **unavailable** |

### Size snapshot (build report)

| Metric | Value |
| --- | --- |
| HTML raw / gzip / brotli | 779.0 / 274.0 / 230.7 KiB |
| Critical pack raw / gzip | 673.8 / **240.2** KiB (WARN) |
| Critical JS packed (src) | 663.8 KiB packed (1001.9 KiB src); WGSL **33.4%** of packed JS |
| Deferred (7 chunks) | 101.1 KiB packed / 32.6 KiB gzip |
| Largest modules (gzip) | `app.js` 45.9 · `shaders.js` 40.8 · `astro-data.js` 29.5 · `fish.js` 19.9 · `world-gen.js` 15.4 · `shore.js` 14.8 · `underwater.js` 13.8 |

### Startup / compile (wgsl-gate LOAD, SwiftShader)

| Phase | ms (software) |
| --- | --- |
| device | 7 |
| heights | 344 |
| planting | 968 |
| ocean | 1136 |
| shore | 1341 |
| pipelines (parallel, 22) | 5603 |
| frame1 / ready | 5608 / 5631 |
| Slowest pipeBoot | `terrain` ~5595 ms cumulative wall (parallel kick) |

**Label:** these ms are **SwiftShader**. Do not treat as M1 Pro / discrete frame or compile cost.

### Steady-state (perf-bench med, headless-read)

| Signal | Value | Caveat |
| --- | --- | --- |
| Renderer | `google / swiftshader` | software |
| Viewport | 1152×648 | |
| envReady | ~5729 ms | software |
| cpuFrame avg / p95 | 1.03 / 3.0 ms | encode+sim on CPU; not GPU fill |
| cpuSim / cpuEncode avg | 0.48 / 0.14 ms | |
| Draws / frame avg | **~385** (indexed ~376) | count only |
| Render / compute passes | ~11.5 / 3 | |
| Dispatches / frame | 31 | |
| GPU buffers | 142 · ~**51.3 MiB** | |
| Textures / pipelines | 31 · 23 render + 21 compute | |
| JS heap used | ~147.5 MiB | |
| Fluid (med) | 81920 particles · FFT 128² · 3 cascades | |
| `gpuTimestampMs` | unavailable (0 / unresolved on software) | **no real-GPU pass map** |

---

## 2. Dead / duplicate candidates

**None removed in this PR.** Candidates only — each needs a behavior lock before deletion.

| ID | Candidate | Evidence | Risk if wrong |
| --- | --- | --- | --- |
| **ME-D-01** | Duplicate CPU/GPU hash+noise | `island.js` `ihash`/`vnoise`/`fbm` · `app.js` `hash21xz`/`n2xz`/`seaBedProcCPU` · `shaders.js` `hash21`/`n2`/`seaBedProc` · `world-gen.js`/`audio.js`/`score.js` LCG `1664525` | Seafloor / terrain seams; audio identity |
| **ME-D-02** | Dual bed height authors | Island field (`coastHeight` bed) + open-ocean `seaBedProc` (+ CPU twin); mound² vs mound⁴ drift already noted in seafloor inventory | Far-bed discontinuity; **seafloor lane owns fix** |
| **ME-D-03** | Falsely “deferred” boot eval (inventory incomplete until table below) | Several `ww-deferred-*` chunks eval before `playing:true` while still counted as deferred gzip — see **§2.1** | Size metric lies about startup CPU; a partial “fix one chunk” PR can claim ME-P1-03 while cabin/wreck/deep-sea still boot-eval |
| **ME-D-04** | Orphan tooling misread as product | `astro-bake.js` not in pack (test/tooling via `astro-check`); `ambient-audio-verify.mjs` / `audio-fix-verify.mjs` not in health-gate | Deleting breaks tests / manual audio QA — **not dead** |
| **ME-D-05** | Stale open ocean PRs | Origin still lists #114, #111, #106, #104, #101, #63, #55, #54 on ancient bases | Accidental dual rewrite of shore/FFT |
| **ME-D-06** | CI budget double-run | `budget-gate.yml` then `health-gate` re-runs budget/security | Time only; no fidelity impact |
| **ME-D-07** | Manual audio verify outside health | Two CDP audio scripts exist; not in 24/24 | Coverage gap, not bloat |

### 2.1 Full `ww-deferred-*` eval timing (tip `6946a0a` / `app.js` + `audio.js`)

Timing labels: **top-level** = script parse/exec before boot; **boot** = during device/world init before first `playing:true`; **first-use** = gated helper on Enter / audio / feature path; **opt-in** = query/key only.

| Chunk id | File(s) | Eval site | Timing | False deferral? |
| --- | --- | --- | --- | --- |
| `ww-deferred-places` | `places-data.js` | `app.js` ~405 `eval(...)` | **top-level** | **Yes** — always before boot |
| `ww-deferred-overlook-cabin` | `overlook-cabin.js` | `app.js` ~2343–2344 during planting/boot | **boot** | **Yes** — default Enter path |
| `ww-deferred-ancient-wreck` | `ancient-wreck.js` | `app.js` ~2358–2359 during planting/boot | **boot** | **Yes** — default Enter path |
| `ww-deferred-deep-sea` | `deep-sea.js` | `app.js` `ensureDeepSea()` ~2429–2435; **called immediately** at ~2435 | **boot** | **Yes** — helper exists but invoked before first frame |
| `ww-deferred-stream` | `stream.js` | `app.js` ~2645–2646 during load (comment: “eval during load like deep-sea”) | **boot** | **Yes** — critical system still labeled deferred |
| `ww-deferred-score` | `score.js` | `audio.js` `ensureScore()` ~7–12 via `startIslandScore` | **first-use** | **No** — honest optional (music graph) |
| `ww-deferred-bench` | `bench.js` | `app.js` `ensureBench()` ~3301–3306 | **opt-in** (`?bench` / B·G path) | **No** — honest optional harness |

**ME-P1-03 rule:** acceptance requires addressing or reclassifying the **full false set** (places, overlook-cabin, ancient-wreck, deep-sea, stream). Moving only `places` while leaving cabin/wreck/deep-sea/stream boot-eval does **not** close ME-P1-03. Score + bench stay the honest post-boot / opt-in pair.

**Hygiene this pass:** none. No clearly gated, zero-fidelity-risk dead export found that is safe to delete without a dedicated check.

---

## 3. Algorithm-vs-quality opportunities (no fidelity cuts)

Ranked for later phases. **Forbidden levers:** reduce seafloor geological detail, leaf/tree density for bytes, wildlife counts as a “perf win,” or replace procedural audio with simpler beds.

| ID | Opportunity | Mechanism (keep quality) | Phase hint |
| --- | --- | --- | --- |
| **ME-A-01** | Shared procedural RNG / noise module | One CPU + one WGSL contract; callers keep seeds/amplitudes | 3 |
| **ME-A-02** | Honest post-Enter deferral | Move false set in §2.1 (places/cabin/wreck/deep-sea/stream) + optional astro-data to true first-use; keep criticalGzip honest | 9 |
| **ME-A-03** | Pipeline compile scheduling | Already parallel; measure real-GPU exclusive vs parallel; trim unused first-frame pipes without dropping visual systems | 7 / 9 |
| **ME-A-04** | Draw / instance batching | ~385 draws/frame — instance/merge **without** dropping species or LODing away geology | 4 / 5 / 7 |
| **ME-A-05** | Seafloor efficiency **with** richer geology | Chunk reuse, deterministic caches, coverage tests — owned by seafloor lane; efficiency helps deliver rocky continuity, never a smooth fallback | 4 (seafloor) |
| **ME-A-06** | Wildlife sim LOD via `wildlife-core` | Extend shared steer/cull; insects/fish through `envSim` (ER-LW-03 remainder) | 5 |
| **ME-A-07** | Audio graph reuse | Keep mix identity (`audio-mix-check`); share buffers/voices; no generic SFX pack | 6 |
| **ME-A-08** | Memory / GC ownership | ~51 MiB GPU buffers + ~148 MiB JS heap — pool/recycle; no texture resolution cuts | 8 |
| **ME-A-09** | AST minify **after** deferral math | Measure only; prefer honest deferral (PEA-P2-03) | 9 |
| **ME-A-10** | Real-GPU `?perf` matrix | Required before claiming pass wins (ER-P1-01) | 10 |

---

## 4. GPU / CPU / audio / startup findings

### GPU

- Instruments exist: `perf-drain.js`, `?perf` / `?read`, `perf-bench.mjs`, named `PERF.pipeMs` / pass list.
- On this VM, timestamp queries return **0 / unresolved** — **no pass GPU ms**. Optimize from real-GPU evidence later.
- Boot wall dominated by **pipeline compile** on SwiftShader (~5.6 s); planting ~1 s; heights ~0.3–0.4 s.
- Abyss skirt is coarse (28 radial rings) — **geometry upgrade is a fidelity/seafloor task**, not an efficiency cut target.

### CPU

- Steady-state CPU frame on software is cheap (~1 ms avg) vs GPU software cost (unmeasured).
- Hot authors by LOC / gzip: `app.js`, `shaders.js`, `shore.js`, `fish.js`, `world-gen.js` — conflict and review cost, not automatic delete candidates.
- Sim work: ocean FFT + FLIP shore + wildlife; keep solvers; schedule/reuse only.

### Audio

- Identity locked by `audio-mix-check` / `audio-graph-check` (in health 24/24).
- #159 wires beds through `envSimHooks` / `envSimWindAt` — preserve; do not replace with stock beds.
- Manual CDP verifiers remain outside health-gate (ME-D-07).

### Startup / bundle

- `criticalGzip` WARN at 240.2 / 250 — thin headroom for living-world content **without** raising caps silently.
- Deferred chunks still eval during boot (ME-D-03 / ER-P1-02) — primary **code-efficiency** lever that does not touch fidelity.
- `astro-data.js` ~29.5 KiB gzip sits in critical pack — candidacy for true deferral **with** night-sky acceptance locks (not deletion of stars).

---

## 5. Ranked backlog (ME-\*)

Status key: `open` · `blocked` · `done`

| ID | Title | Status | Depends | Acceptance |
| --- | --- | --- | --- | --- |
| **ME-P1-01** | This audit + tip baselines recorded | `recorded in PR #160 (pending land)` — **not** merged to `main` | — | Doc + measured gates on tip `6946a0a`; three scorecards filled; status becomes `done` **only after** #160 merges |
| **ME-P1-02** | Real-GPU perf matrix | `open` | Jordan GPU host | Same presets as `perf-bench --mode perf`; non-null pass ms; SwiftShader labeled |
| **ME-P1-03** | Honest deferred-chunk boot trace | `open` | §2.1 inventory | Inventory = full §2.1 table; fix **or** reclassify each false deferral (places, overlook-cabin, ancient-wreck, deep-sea, stream); measured boot note; score/bench remain honest |
| **ME-P1-04** | CriticalGzip headroom plan (no fidelity cuts) | `open` | ME-P1-03 | Written KiB levers (deferral/astro first); no poly/audio/seafloor cuts; no silent cap raise |
| **ME-P1-05** | Park/close stale ocean PRs | `open` | Founder/coordinator | Ancient shore/FFT PRs closed or parked; no dual rewrite |
| **ME-P2-01** | Shared noise/RNG module | `open` | Seafloor architecture | Single CPU+WGSL contract; gates prove bed/terrain/audio seeds unchanged |
| **ME-P2-02** | Draw/instance audit on real GPU | `open` | ME-P1-02 | Profile ~385 draws; batch without dropping content |
| **ME-P2-03** | Pipeline first-frame trim | `open` | ME-P1-02 | Unused-at-boot pipes deferred; opening picture + WGSL load preserved |
| **ME-P2-04** | Wildlife/envSim completion | `open` | ER-LW-03 | Insects/fish through env-sim; no second weather clock |
| **ME-P2-05** | Audio buffer/voice reuse | `open` | audio checks | Mix identity unchanged; measured CPU/alloc win |
| **ME-P2-06** | Product npm script aliases | `open` | — | `build`/`health`/`wgsl`/`budget` (ER-P2-01) |
| **ME-P3-01** | Memory/GC ownership pass | `open` | ME-P1-02 | Buffer/texture lifetime doc + measured heap; no resolution cuts |
| **ME-P3-02** | AST minify measurement | `open` | ME-P1-04 | Tip delta table or dated reject |
| **ME-P3-03** | Efficiency regression suite | `open` | ME-P1-02 | Size + startup + (real-GPU) frame/pass locks; fidelity gates separate |

**Explicit non-goals for ME-\* work:** fidelity reductions to seafloor, trees/veg, wildlife, ocean FFT, or procedural audio; Pages deploy; implementer Mac self-sign-off.

---

## 6. Three scorecards (current baselines)

### A — Code efficiency

| Metric | Baseline (tip `6946a0a`) | Target direction |
| --- | --- | --- |
| criticalGzip | **240.2 KiB** (WARN vs 250) | ↓ toward ≤220 WARN-clear **via deferral/dedupe**, not content cuts |
| pageGzip / brotli | 274.0 / 230.7 KiB | Hold or ↓ without fidelity loss |
| Manifest | 22 critical + 7 deferred | Honest delivery tiers |
| Dup noise/bed authors | Multiple (ME-D-01/02) | Consolidate with locks |
| Dead product JS | None proven | Delete only with gates |
| Health checks | **24/24** | Hold; extend when new systems land |

### B — Runtime efficiency

| Metric | Baseline (this VM) | Target direction |
| --- | --- | --- |
| ready / envReady (SwiftShader) | ~5.6–5.7 s | Measure on real GPU; ↓ compile/planting without dropping systems |
| cpuFrame avg (med, software) | ~1.03 ms | Hold; not the bottleneck on software |
| Draws / frame | ~385 | ↓ **only** via batching/instancing/pass merge — **never** by removing grass/fish/bird/boulder/tree instances or thinning geology (auto-RETURN if cited as ME win) |
| GPU buffer bytes | ~51.3 MiB | Pool/reuse; no forced low-res |
| Pass GPU ms | **unmeasured** (software) | Fill via ME-P1-02 |
| Fluid / FFT settings (med) | 82k particles · 128² · 3 cascades | **Hold** until real-GPU proves headroom *and* fidelity card stays green |

### C — Visual / sim / audio fidelity

| Domain | Baseline status | Efficiency rule |
| --- | --- | --- |
| Permanent rocky seafloor | Incomplete vs ultimate directive (smooth/sand-dominant regions; coarse abyss skirt; shading≠height) — **seafloor lane** | Efficiency may only **enable** richer geology + coverage tests — never smooth/flat fallbacks |
| Ocean FFT + shore FLIP | Present; identity checks in health | Do not replace with cheaper fake sea |
| Trees / foliage | #152 geometric cutouts on tip; Mac eye-check still welcome | No opacity/blur conceal; no density cuts for bytes |
| Wildlife | fish / birds / insects / deep-sea packs | No count cuts for benchmarks; use LOD/cull algorithms |
| Procedural audio | Mix/graph checks green; env-sim wired | Preserve Windward identity; no stock SFX |
| Shared env sim | `env-sim.js` landed (#159) | One weather/gust clock |
| Discrete-GPU eye-check | **Not done** this pass | Required before visual “improved” claims |

**Scorecard policy:** a change that improves A or B while regressing C is a **fail**, even if gzip or FPS look better.

**Citing this audit (#160) never authorizes:** seafloor smooth/flat/featureless fallbacks, tree or wildlife density cuts, ocean FFT / FLIP downgrade, or stock/generic audio beds. Efficiency follow-ons must keep scorecard C green.

---

## 7. What this pass deliberately did not do

- No ocean / FFT / shore rewrite.
- No audio graph rewrite.
- No seafloor heightfield or `uwSeabedShade` edits (avoids WSR-203 collision).
- No tree/wildlife density reductions.
- No merge, no Pages publish, no Mac self-sign-off.
- No invented real-GPU frame times.
- ME-P1-01 is **recorded pending land** — open PR ≠ landed on `main`.

---

## 8. Recommended next sequence

1. Land this Phase 1 audit (docs).
2. Seafloor lane continues permanent rocky coverage (**fidelity card**).
3. **ME-P1-03 / ME-P1-04** — honest deferral + criticalGzip plan (code card, no fidelity cuts).
4. **ME-P1-02** — real-GPU matrix before shader/pass surgery.
5. Later phases per max-efficiency directive (shared proc gen → terrain/veg → wildlife → audio → WebGPU → memory → startup → regression kill).
