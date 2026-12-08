# Windward Master Audit — Stage 1

| | |
| --- | --- |
| Scope | Honest engineering master audit (docs-first). Verify published claims vs tip code. Seed companion stubs. |
| Tip audited | Origin `main` `6946a0ad74b69ba91aeccb80fff813917f1c4c33` (post foliage #152 + living-world env-sim #159) |
| Page SHA-256 | `e480fbeabd2f17b44b6ef00477c2b7f88c73d82a43a23ce604512d4d0ffd8775` (797,686 bytes) |
| Build id (FNV-1a) | `2c8f3bab55dad6c2` |
| Audit date | 2026-12-07 (America/New_York) |
| Auditor role | Stage 1 master audit (implementer self-check; **not** independent AEI acceptance; **not** Mac / discrete-GPU sign-off) |
| Operating brief | Jordan honest engineering review (2026-12-07) + ultimate island / max-efficiency / ultimate-realism directives |
| Companions | [`PRINCIPAL_ENGINEER_AUDIT.md`](PRINCIPAL_ENGINEER_AUDIT.md) · [`ENGINEERING_ROADMAP.md`](ENGINEERING_ROADMAP.md) · [`LIVING_WORLD_ARCHITECTURE.md`](LIVING_WORLD_ARCHITECTURE.md) · [`MAXIMUM_EFFICIENCY_AUDIT.md`](MAXIMUM_EFFICIENCY_AUDIT.md) (**PR #160**, open at audit time) |

**Governing rule.** No model, agent, or workflow may declare work successful without independent evidence (`AEI/CHARTER.md`). This document records inspection + gate measurements. It does **not** invent real-GPU frame times, visual “fixed” claims, or listen-test passes.

**ID namespaces (do not collide).**

| Prefix | Owner doc |
| --- | --- |
| `WMA-*` | This master audit |
| `PEA-*` / `ER-*` | Principal engineer audit / engineering roadmap |
| `ME-*` | Maximum efficiency audit (#160) — **do not mint duplicate ME IDs here** |
| `TD-*` | Root `WINDWARD_TECHNICAL_DEBT.md` |

---

## 1. Gates & baselines (this VM)

Environment: Node `v22.23.5` · Chrome present · **SwiftShader** software WebGPU.

| Command | Result |
| --- | --- |
| `node source/build.mjs` | PASS; `criticalGzip` **240.2 KiB** / target 250 (**WARN**, +9.8 KiB headroom); pageGzip 274.0; pageBrotli 230.7 |
| `node source/health-gate.mjs` | PASS **24/24** (includes `env-sim-check`) |
| Page digest | SHA-256 `e480fbea…d8775`; build id `2c8f3bab55dad6c2` |

`wgsl-gate.mjs` (full browser compile + load) was **not** re-run in this docs-only pass. Last sibling measurement on the same tip (efficiency PR #160 worker notes): STATIC OK; LOAD OK `playing:true` on SwiftShader. This audit does **not** claim a fresh WGSL load.

`perf-bench.mjs` was **not** re-run here. Sibling #160 med headless-read on tip: draws ~385; GPU timestamps unavailable on software. Historical SwiftShader ready ~5.2–5.6 s (Stage 13 / PEA / TD docs) — treat as software-only until re-measured on this tip.

### Claim vs code — snapshot

| Published claim (eng records / directives) | Tip reality |
| --- | --- |
| `app.js` ~4k lines | **4425** LOC — confirmed |
| Main-thread world gen ~1.0–1.9 s | Still on main thread (`heights` + `planting`); Stage 13 SwiftShader **1.0–1.9 s** depending on preset — **not re-timed this pass** |
| Shader startup ~5.2–5.6 s SwiftShader | Historical software ready in that band; **tip not re-benched here** |
| Physical GPU frame times unmeasured | **Still true** — no tip real-GPU matrix |
| Universal rocky seafloor not demonstrated | **Still true** — see §4 |
| Auto tests ≠ listening / visual inspection | **Still true** — audio/visual gates are CPU/WGSL locks |
| `criticalGzip` above warn band | **240.2 KiB** WARN (warn 220 / target 250) |
| Shared env-sim foundation | **Landed** (#159): `env-sim.js` + audio/birds consumers; `env-sim-check` in health |
| Foliage hash stipple | **Landed** (#152): geometric cutouts on tip |

---

## 2. Architecture inventory (verified)

### Layout

| Area | Role on tip |
| --- | --- |
| `source/*.js` + `ui.css` | Modular product → packed `index.html` |
| `source/build.mjs` | Zero-dep deterministic packer; 22 critical + 7 deferred |
| `source/*-gate.mjs` / `*-check.mjs` | Health (24), WGSL, budget, security, unit locks |
| Root `WINDWARD_*.md` | Canonical eng docs — **many still pinned to Stage 13 SHA `5ef5be46…` / `1cee349`** |
| `docs/` | PEA, living-world arch, engineering roadmap, this audit + Stage 1 stubs |
| `AEI/`, `company/` | Governance — orthogonal to page load |

### Largest modules (LOC, tip)

| Module | LOC | Notes |
| --- | ---: | --- |
| `app.js` | 4425 | Boot, placement, camera, pass list, device-loss, UI |
| `shaders.js` | 3999 | Core WGSL (water, terrain, sky, foliage, …) |
| `shore.js` | 1868 | FLIP/PIC nearshore |
| `fish.js` | 1769 | Marine life |
| `world-gen.js` | 1415 | Plant meshes / forest mask (Stage 12 extract) |
| `underwater.js` | 1289 | UW lighting, `uwSeabedShade`, boulder plant |
| `sky.js` | 1195 | Atmosphere / clouds / storm |
| `env-sim.js` | 80 | Named living-world read hooks (#159) |

### Systems map (preserve)

Single-file pack · FFT ocean + nearshore · volumetric clouds/atmosphere · procedural veg/rocks · UW reef/fish · insects/birds · procedural audio + music · instancing · fly-through bench · size/security gates · env via shared state (`env.js` writers → `env-sim.js` readers).

---

## 3. Findings (WMA-*)

Each finding: severity · evidence · files · solution · complexity · deps · validation. Cross-refs to `PEA-*` / `ER-*` / `ME-*` / `TD-*` where the backlog already owns the work — **do not duplicate backlog IDs**.

### Critical / High

#### WMA-S1 — Universal rocky seafloor absent vs permanent requirement

| | |
| --- | --- |
| **Severity** | **Critical** (product requirement) |
| **Evidence** | Open-floor 16 m height ranges on tip `coastHeight`: (400,50)=**0.60 m**; (150,150)=**0.46 m**; (100,0)=**0.69 m**; (450,−150)=**1.02 m**. Base bed = radial ramp + ±1.1 m fbm (`island.js` ~131–132). Authored macros (reef/trench/seamount) exist, but large open shelves stay nearly planar. `uwSeabedShade` is albedo/normals only. `makeSeaBoulder` / `plantUnderwaterWorld` = sparse instances on the field — rocks-on-plane. `seaBedProc` / CPU twin = smooth low-freq roll; mound² (WGSL) vs mound⁴ (CPU) drift. Abyss skirt: `annulusMesh(96, 28, …)` — 28 radial rings. No `seafloor-coverage` gate on tip. |
| **Files** | `source/island.js`, `source/shaders.js` (`seaBedProc`), `source/app.js` (`seaBedProcCPU`, annulus), `source/underwater.js`, `source/stream.js`, `docs/SEAFLOOR_VALIDATION.md` |
| **Solution** | Owned by permanent-seafloor lane (WSR-203 / `ER-ENV-06` once #160 lands): shared multi-scale rocky height on bed path + WGSL/CPU twins + coverage gate. **Not** more boulder scatter alone. |
| **Complexity** | Medium–high (geometry + LOD + locks); fidelity-critical |
| **Deps** | Avoids collision with ME lane (docs only) and foliage/trees until geology lands |
| **Validation** | New coverage check + terrain-zone updates; Jordan GPU eye-check; no Mac self-sign-off by implementer |
| **Cross-ref** | Inventory `internal/seafloor-terrain-inventory.md` (project store); ultimate-realism directive |

#### WMA-P0 — Real-GPU frame / pass times still unmeasured

| | |
| --- | --- |
| **Severity** | High (blocks honest optimize) |
| **Evidence** | `?perf` / `perf-drain` / `perf-bench --mode perf` exist; on SwiftShader timestamps unresolved / drain timeout historically. No tip M1/discrete matrix. |
| **Files** | `source/perf-drain.js`, `source/bench.js`, `source/perf-bench.mjs`, root `WINDWARD_PERFORMANCE.md` |
| **Solution** | Jordan (or GPU host) runs real-GPU matrix; file immutable evidence. Do not optimize passes from software ms. |
| **Complexity** | Low process / high waiting-on-hardware |
| **Deps** | `ER-P1-01` · `ME-P1-02` (same need — one evidence record serves both) |
| **Validation** | Non-null pass ms where queries supported; SwiftShader labeled separately |

#### WMA-P1 — `criticalGzip` WARN, thin living-world headroom

| | |
| --- | --- |
| **Severity** | High (budget risk) |
| **Evidence** | Tip **240.2 / 250** WARN. Caps unchanged in `budget-caps.mjs`. |
| **Files** | `source/budget-caps.mjs`, `source/build.mjs`, `source/astro-data.js`, deferred chunk eval sites in `app.js` |
| **Solution** | Honest deferral / dedupe first (`ME-P1-03/04`, `ER-P0-05`). **Never** cut seafloor geology, trees, wildlife, FFT, or procedural audio to win gzip. |
| **Complexity** | Medium |
| **Deps** | ME Phase 1 backlog; false-deferred evals (`WMA-P2`) |
| **Validation** | Measured KiB before/after; no silent cap raise |

### Medium

#### WMA-P2 — Falsely “deferred” chunks still eval at boot

| | |
| --- | --- |
| **Severity** | Medium |
| **Evidence** | `ww-deferred-places` eval at `app.js` ~405 (top-level). `ww-deferred-stream` ~2645 during load. Cabin / ancient-wreck / deep-sea also path-eval during boot. Only `score` / `bench` are genuinely post-boot. |
| **Files** | `source/app.js`, `source/build.mjs` |
| **Solution** | True first-use deferral **or** reclassify; keep criticalGzip honest. |
| **Complexity** | Medium (lifecycle + size metric) |
| **Deps** | `TD-05` · `PEA-P1-02` · `ME-D-03` / `ME-P1-03` |
| **Validation** | Boot trace of which chunks run before `playing:true` |

#### WMA-P3 — Monolithic `app.js` conflict / review cost

| | |
| --- | --- |
| **Severity** | Medium |
| **Evidence** | 4425 LOC still owns boot + frame + placement. Stage 12 already extracted meshes + voice. |
| **Files** | `source/app.js` |
| **Solution** | Measured seam extractions (camera/lifecycle/pass list) — **no** wholesale rewrite / vanity render graph. |
| **Complexity** | Medium per seam |
| **Deps** | `TD-01` · `PEA-P1-01` · `ER-P1-03` |
| **Validation** | Behavior locks + hash gates green; LOC responsibility shrinks |

#### WMA-P4 — Canonical root docs cite stale tip / health counts

| | |
| --- | --- |
| **Severity** | Medium (provenance) |
| **Evidence** | `WINDWARD_ARCHITECTURE.md`, `WINDWARD_TESTING.md`, `WINDWARD_PERFORMANCE.md`, etc. still cite Stage 13 `1cee349` / SHA `5ef5be46…` and health **21/21** or **20/20**. Tip is `6946a0a` / `e480fbea…` / health **24/24**. PEA already flagged this at older tip (`PEA-P0-03`). |
| **Files** | Root `WINDWARD_*.md` |
| **Solution** | Refresh tip fingerprint section **or** point to this audit + PEA + ME as current; label Stage 13 historical. |
| **Complexity** | Low–medium (doc churn) |
| **Deps** | `ER-P0-04` · `ER-P1-05` (update target to **24/24**) |
| **Validation** | One obvious current tip SHA; no live claim of `5ef5be46…` |

#### WMA-P5 — Stale open ocean PRs on ancient bases

| | |
| --- | --- |
| **Severity** | Medium |
| **Evidence** | Origin still open: #114, #111, #106, #104, #101, #63, #55, #54 — bases far behind `6946a0a`. Dual-rewrite risk with shore/FFT. |
| **Files** | (PRs only) |
| **Solution** | Park/close via founder/coordinator (`ME-P1-05` · `ER-P1-06`). |
| **Complexity** | Process |
| **Deps** | Coordinator |
| **Validation** | Active visual set documented; no accidental ancient merge |

#### WMA-P6 — CPU/GPU noise + dual bed authors

| | |
| --- | --- |
| **Severity** | Medium (correctness / seam risk) |
| **Evidence** | Multiple hash/fbm implementations across `island.js`, `app.js`, `shaders.js`, world-gen/audio/score. `seaBedProc` mound² vs `seaBedProcCPU` mound⁴. |
| **Files** | listed above |
| **Solution** | Shared noise contract later (`ME-A-01` / `ME-P2-01`); bed twin fix owned by **seafloor lane**. |
| **Complexity** | Medium |
| **Deps** | Seafloor architecture before aggressive RNG unify |
| **Validation** | Bed/terrain/audio seed locks unchanged where required |

### Lower / tracking

#### WMA-P7 — Full `wgsl-gate` not in CI

| | |
| --- | --- |
| **Severity** | Medium→High for release integrity |
| **Evidence** | CI: budget + health (static WGSL) + security. No workflow runs full `wgsl-gate.mjs`. |
| **Cross-ref** | `PEA-P0-02` · `ER-P0-03` |
| **Solution / validation** | Path-filtered CI job; headless ≠ visual sign-off |

#### WMA-P8 — Auto gates ≠ eye / ear acceptance

| | |
| --- | --- |
| **Severity** | Standing constraint |
| **Evidence** | `audio-mix-check` / `audio-graph-check` are parametric; underwater/terrain checks lock math; SwiftShader never pictures. |
| **Solution** | Keep automated locks; require Jordan GPU + listen for fidelity claims. Seed stubs: [`VISUAL_REGRESSION.md`](VISUAL_REGRESSION.md), [`AUDIO_QUALITY.md`](AUDIO_QUALITY.md). |

#### WMA-P9 — Main-thread planting / heights

| | |
| --- | --- |
| **Severity** | Medium (startup) |
| **Evidence** | TD-07 historical 1.0–1.9 s software; still synchronous in boot path. |
| **Cross-ref** | `TD-07` · `ER-P2-02` (after real-GPU) |
| **Solution** | Workers / incremental only after measurement — not a fidelity cut |

---

## 4. Universal rocky seafloor — status vs Jordan’s permanent requirement

**Requirement (ultimate realism / ultimate island):** continuous, geographically consistent **rocky** underwater terrain at every depth and distance. Forbidden: smooth/flat/featureless fallbacks; rocks-on-plane alone; LOD that erases geology. Sand only if documented with geological context. Coverage regression tests required.

### Status on tip `6946a0a`: **NOT MET**

| Layer | Present? | Counts as permanent rocky seafloor? |
| --- | --- | --- |
| Authored bathymetry macros in `coastHeight` | Yes (reef, wall, trench, seamounts, …) | **Partial** — macros ≠ continuous rocky micro→macro geology |
| Open-shelf geometric relief | Mild fbm; measured ranges often **&lt; 1.2 m / 16 m** | **No** — featureless at mesh scale |
| `uwSeabedShade` biomes | Yes | **No** — shading only |
| Boulder / coral instances | Yes | **No** — rocks-on-plane |
| `seaBedProc` far bed | Smooth roll + mounds | **No** — not rocky ridge character |
| Abyss skirt resolution | 28 rings / ~0.9–1.6 km | **Weak** — coarse; fidelity upgrade ≠ efficiency cut |
| Stream coarse LOD underwater | Dive forces fine (`stream.js`) | Mitigation only; flat bed still plates if range tiny |
| Coverage / flat-fallback gate | **Absent** on tip | **Gap** |

**Lane ownership:** permanent seafloor implementer (WSR-203). Efficiency audit (#160) must **enable** richer geology, never recommend smooth fallbacks (`ME-A-05`). Master audit does not rewrite bed code.

**Detail / acceptance outline:** [`SEAFLOOR_VALIDATION.md`](SEAFLOOR_VALIDATION.md).

---

## 5. Cross-link: Maximum Efficiency Audit (#160)

At audit time, Origin **PR #160** (`cursor/maximum-efficiency-audit-e565`) is **open** with `docs/MAXIMUM_EFFICIENCY_AUDIT.md` + ME backlog + roadmap refresh on the same tip SHA/digest this audit measured.

**Collision policy.**

- Master audit uses **`WMA-*` only** for new finding IDs.
- Efficiency work stays **`ME-*`**; modernization stays **`ER-*` / `PEA-*`**; debt stays **`TD-*`**.
- Shared needs (real-GPU matrix, honest deferral, criticalGzip plan, stale PR hygiene) are **one backlog item with two citations**, not two competing tickets.
- When #160 merges, treat [`MAXIMUM_EFFICIENCY_AUDIT.md`](MAXIMUM_EFFICIENCY_AUDIT.md) as the efficiency scorecard source of truth; this file remains the product/realism + seafloor-status umbrella.
- Do **not** fork a second efficiency backlog in this PR.

Merged insight (both audits agree on tip):

| Topic | Agreement |
| --- | --- |
| Tip digest | `e480fbea…` / build `2c8f3bab55dad6c2` / criticalGzip **240.2 WARN** / health **24/24** |
| Seafloor | Incomplete vs permanent requirement |
| Real GPU | Unmeasured |
| False deferral | places/stream(/wreck/deep-sea) boot-eval |
| Forbidden lever | Fidelity cuts to win benchmarks |

---

## 6. Stage map (honest review stages)

Aligned to operating brief; Stage 1 = this document.

| Stage | Focus | Stage 1 fill |
| --- | --- | --- |
| 1 | Master audit + baselines | **This PR** |
| 2 | Architecture / code quality | Outline in [`ARCHITECTURE_DECISIONS.md`](ARCHITECTURE_DECISIONS.md); seams via `ER-P1-03` |
| 3 | Terrain geology (land) | Deferred — seafloor first per Jordan priority |
| 4 | Permanent rocky seafloor | Active lane; see §4 |
| 5–7 | Trees / wildlife / aquatic | [`REALISM_ROADMAP.md`](REALISM_ROADMAP.md) stubs |
| 8–9 | Env sim / audio quality | Env-sim P0 landed; audio stub |
| 10–12 | Ocean/atmosphere / WebGPU / startup | Perf stub; ME owns algo efficiency |
| 13 | Full visual/audio/hardware validation | Visual + audio stubs; Jordan GPU |

**Jordan priority order:** underwater geological world everywhere → trees/forest → real animal behavior on geometry → env coherence → graphics+perf together.

---

## 7. Companion stubs seeded this PR

| Doc | Role |
| --- | --- |
| [`REALISM_ROADMAP.md`](REALISM_ROADMAP.md) | Living-world / island realism stages |
| [`PERFORMANCE_REPORT.md`](PERFORMANCE_REPORT.md) | Measured software baselines; real-GPU TBD |
| [`VISUAL_REGRESSION.md`](VISUAL_REGRESSION.md) | What auto tests do **not** cover; eye-check checklist |
| [`AUDIO_QUALITY.md`](AUDIO_QUALITY.md) | Mix/graph locks vs listen tests |
| [`SEAFLOOR_VALIDATION.md`](SEAFLOOR_VALIDATION.md) | Permanent rocky requirement + tip gap + future gate |
| [`ARCHITECTURE_DECISIONS.md`](ARCHITECTURE_DECISIONS.md) | ADR stubs for pack, env-sim, anti-rewrite |
| [`MAXIMUM_EFFICIENCY_AUDIT.md`](MAXIMUM_EFFICIENCY_AUDIT.md) | Owned by #160 — link only until merged |

---

## 8. What this pass deliberately did not do

- No `source/` ocean, audio, seafloor, or foliage rewrites.
- No invented Mac / discrete-GPU frame times or visual passes.
- No merge, no Pages publish.
- No duplicate `ME-*` backlog minting.
- No AEI First Acceptance declaration.

---

## 9. Recommended next sequence

1. Land this Stage 1 docs PR (review only).
2. Land or rebase **#160** efficiency audit; keep ID namespaces separate.
3. **Permanent rocky seafloor** implementer continues (highest product priority).
4. Real-GPU matrix (`ER-P1-01` / `ME-P1-02`) before pass surgery.
5. Honest deferral + criticalGzip plan without fidelity cuts.
6. Later: trees → wildlife habitat → ecology polish → full visual/audio validation.
