# Windward Natural Systems — Phase 0 Baseline

| | |
| --- | --- |
| Program | Natural Systems (owner-authorized Dec 8, 2026) |
| Phase | **0 — repository baseline only** (no product code in this PR) |
| Author role | Cursor implementation lead |
| Verifier role | Grok (independent; does not rewrite the same files) |
| Merge / Pages | Owner (Jordan) only |
| Inspected tip | Origin `main` `e3360171b26f078627567ef077d016ac2c0979ba` |
| Inspected at | 2026-12-08 (America/New_York) |
| Live Pages | https://jordanz00.github.io/Windward/ |
| Live `index.html` SHA-256 | `148601ba6e59e5a19eaf5531a050762477bd69add4b03eb28392d33d340eb06d` (812,423 bytes) |
| Build id (FNV-1a) | `cab6ce931406aca2` |
| Labels | PASS / CONDITIONAL / RETURN / **UNVERIFIED** |

**Hard constraints this program must preserve:** FFT spectral ocean, single-file HTML build (`node source/build.mjs` → `index.html`), deterministic procedural generation (fixed seeds / mesh fingerprints).

**Governing rule:** no model or agent may declare success without independent evidence (`AEI/CHARTER.md`). SwiftShader / headless green ≠ visual PASS. Mac / discrete-GPU eye-check required for immersion or “looks right” claims. Listen tests required for audio immersion claims.

Overnight / Stage 1 docs that still cite tip `6946a0a` (pre–#162/#163) are **hints only**. Claims below are re-checked against the tip listed in the table.

---

## 1. Tip fingerprint (verified this pass)

| Check | Result | Notes |
| --- | --- | --- |
| `git rev-parse origin/main` | `e336017…` | Fast-forward from prior local `6946a0a` (+10 commits) |
| Product lineage | `a400a84` (#162 seafloor) → `417a584` (#163 forest) → docs `#160/#161/#164` → `e336017` | Docs after `417a584` did not change packed page SHA |
| `node source/build.mjs` | PASS | Deterministic rebuild; `id:cab6ce931406aca2` |
| `node source/health-gate.mjs` | PASS **25/25** | Includes `seafloor-coverage-check` |
| Budget | `criticalGzip` **244.3 KiB** / 250 target **[WARN]** | pageGzip 278.1 OK; pageBrotli 233.5 OK |
| Pages live digest | SHA-256 matches local `index.html` | `Last-Modified: 2026-12-08 13:44:16 UTC` |
| Real-GPU visual sign-off | **UNVERIFIED** | No Mac / discrete-GPU acceptance claimed for #162/#163 |
| Audio listen suite | **UNVERIFIED** | Mix/graph locks only |

Landed product since the Stage 1 master-audit tip (`6946a0a`): foliage geometric cutouts (#152), living-world `env-sim` wiring (#159), permanent rocky seafloor Phase 1 (#162), forest anatomy/ecology Phase 2 (#163).

---

## 2. What exists (architecture inventory)

### 2.1 Product modules (natural-systems relevant)

| File | LOC (approx) | Role on tip |
| --- | ---: | --- |
| `source/app.js` | ~4607 | Boot, quality presets, placement ecology, cull/LOD rebuild, capture query params, pass list |
| `source/shaders.js` | ~4029 | Terrain / foliage / water / sea-bed WGSL; `seaFloorRockProc`, `forestNoise`, mesh LOD dissolve |
| `source/shore.js` | ~1868 | Nearshore FLIP/PIC (identity; preserve) |
| `source/fish.js` | ~1769 | Coral / seagrass / reef habitats, fish species + behavior |
| `source/world-gen.js` | ~1641 | Plant meshes, `forestMask` / `ecoPrefs`, `makeTree` / palms / Scatter instancing |
| `source/underwater.js` | ~1289 | UW lighting, seabed shade, boulder plant helpers |
| `source/sky.js` | ~1195 | Atmosphere / clouds / storms |
| `source/stream.js` | ~728 | Camera-centered terrain/grass streaming; coarse LOD plates for deep/flat cells |
| `source/birds.js` | ~713 | Birds; env-sim consumers |
| `source/insects.js` | ~873 | Insects / flower shrubs |
| `source/island.js` | ~525 | Fixed-seed coast SDF + shared `seaFloorRock` geology |
| `source/ocean.js` | ~428 | Spectral FFT ocean (identity; preserve) |
| `source/audio.js` + `audio-mix.js` | ~409 + ~small | Procedural beds + mix; env-sim hooked |
| `source/env-sim.js` / `env.js` | small / ~549 | Shared hour/weather/wind; living-world hooks |
| `source/bench.js` | ~253 | In-page `B`/`G` fly-through + thermal |
| `source/deep-sea.js` / `ancient-wreck.js` | deferred | Deep sharks / wreck habitats |

Packer: `source/build.mjs` — 22 critical + 7 deferred chunks → one `index.html`. No runtime network fetches after load.

### 2.2 Habitat / LOD / instancing (tip behavior)

**Instancing.** `Scatter` in `world-gen.js` packs prototype meshes (multi-LOD) into shared vertex/index buffers; `app.js` rebuilds main / mirror / near-shadow instance lists on cull/LOD change (not every frame). Quality presets scale counts (`forest` 380 / 950 / 1700; palms, grass, reef, seagrass, …).

**Forest LOD.** Palms and canopy trees expose 3 prototype LODs with distance cuts + soft cross-fade (`fsMesh` sample-mask when MSAA, otherwise midpoint cut). Shadow path uses coarsest LOD with reach cull.

**Forest habitat / ecology (#163).** `forestMask` + `ecoPrefs` / moisture / wind shelter; zone-aware form picks (rain/kapok/breadfruit/fig/frangipani/pandanus); **30** canopy prototypes (form × age × cultivar); gap/clearing fields; nearest-form anti-clone + local form-fraction caps; saplings / understory / logs. CPU locks in `world-gen-check.mjs` + `terrain-zone-check.mjs`. **Not** a finished ecosystem (no succession, no wildlife expansion in this program’s Phase 2 scope).

**Seafloor geology (#162).** Shared `seaFloorRock` (island CPU) is **numeric twin lockstep** with `seaFloorRockProcCPU` (max|Δ|=0 in `seafloor-coverage-check`). WGSL `seaFloorRockProc` is a **structural / octave string mirror** of that formula — **not** a full GPU↔CPU numeric twin lock (numeric WGSL eval **UNVERIFIED**). Applied into bed height; densified abyss skirt (`128×72` annulus); stream coarse path gated so mild rock is not treated as flat plate. Automated `seafloor-coverage-check.mjs` in health-gate. **Foundation only** — not Mac-eye geology PASS; shading ≠ heightfield.

**Marine habitats (`fish.js`).** Biome zones (shallow garden, wall, kelp shelf, basin, abyss soft coral, wreck). Instanced coral / seagrass / vines; role-based fish (hover, anemone, forage, sand, patrol, school) + turtles/rays/sharks/lanternfish. Coverage of rock instances ≠ continuous geology (addressed by #162 heightfield, not by more boulders alone).

**Streaming LOD (`stream.js`).** Cell rings (hot/warm/predict); ocean FFT + clouds stay global (not paged). Coarse half-res patches only for deep/near-planar beds after #162 threshold tighten — still a residual plate risk if thresholds drift.

### 2.3 Capture & bench capabilities

| Capability | How | Proves |
| --- | --- | --- |
| Still capture | `?shot=&tod=&wx=&q=&read&rf=` → `window.__png` | GPU readback still (adapter-dependent) |
| Multi-frame | `?read&rf=&seq=&stride=` → `window.__pngs` | Sequence without reload |
| Camera place | `?vp=`, `?cam=`, `?at=`, framing offsets | Deterministic framing |
| In-page bench | `B` / `G` / `?bench=1` / `?thermal=N` (`bench.js`) | Frame/CPU/GPU ms when queries exist; holds preset |
| Headless bench | `node source/perf-bench.mjs --presets … --mode headless-read\|perf` | Startup, draws/passes, CPU; **SwiftShader ≠ real GPU ms** |
| View geometry check | `view-check.mjs` | Waterline/occlusion math — not pixels |
| Harness notes | `WINDWARD_NOTES.md` (/tmp harness, not in repo) | Operational, not a Phase 1 manifest |

**Missing for Phase 1:** checked-in visual QA harness + `docs/visual-qa-manifest.md` naming places, params, evidence paths, and PASS/CONDITIONAL/RETURN/UNVERIFIED policy. Existing `docs/VISUAL_REGRESSION.md` is a Stage 1 stub only.

### 2.4 Tests / CI / gates

**Local (this tip):**

| Command | Role |
| --- | --- |
| `node source/build.mjs` | Pack + budget + security |
| `node source/health-gate.mjs` | 25 checks (syntax, manifest, HTML, determinism, budget, WGSL static, unit locks) |
| `node source/wgsl-gate.mjs` | Full WebGPU compile + smoke load (required for WGSL/runtime ships) |
| `node source/perf-bench.mjs` | Multi-preset telemetry |
| `node source/budget-gate.mjs` / `security-gate.mjs` | Size + supply-chain hygiene |

Natural-systems unit locks inside health: `terrain-zone-check`, `world-gen-check`, `seafloor-coverage-check`, `underwater-check`, `ocean-check`, `ocean-optics-check`, `stream-check`, `wildlife-check`, `env-sim-check`, `audio-mix-check`, `audio-graph-check`, …

**CI (`.github/workflows/`):**

| Workflow | Triggers | Runs |
| --- | --- | --- |
| `budget-gate.yml` | push/PR on `source/**`, `index.html` | `budget-gate` + `health-gate` |
| `security-gate.yml` | push/PR | `security-gate` |
| `windward-daily.yml` | cron / dispatch | Company OS + AEI validate (not product visual) |

No CI job runs `wgsl-gate` full load or `perf-bench` on every PR. No visual-diff CI.

### 2.5 Open PRs (Origin, not this program)

Legacy open PRs (ocean/surf experiments) remain open and **out of scope** for Natural Systems Phase 0–6 unless owner reassigns: `#114`, `#111`, `#106`, `#104`, `#101`, `#63`, `#55`, `#54`. Do not land them as part of this program.

---

## 3. What works vs incomplete vs redundant

### 3.1 Works (engineering — not visual PASS)

| System | Status | Evidence |
| --- | --- | --- |
| Single-file deterministic build | Works | health `deterministic-build` + matching Pages SHA |
| FFT ocean + shore identity preserved | Works | Modules present; ocean locks green |
| Rocky seafloor Phase 1 foundation | Works (CPU twin + WGSL structural mirror) | `seafloor-coverage-check` PASS; CPU lockstep Δ=0; WGSL octave/string mirror only (numeric GPU twin **UNVERIFIED**); denser skirt |
| Forest Phase 2 anatomy / placement ecology | Works (CPU locks) | 30 prototypes; zone/anti-clone checks; health 25/25 |
| Geometric foliage cutouts (#152) | Landed | Shader path; Mac eye still welcome |
| Env-sim shared wind/weather hooks (#159) | Landed | `env-sim-check` green; audio/birds consumers |
| Instancing + view cull/LOD rebuild | Works | `Scatter.collect` + app cullKey path |
| Capture query surface | Works | Documented in README / NOTES; used historically for README stills |
| Headless perf harness | Works (software) | `perf-bench.mjs`; historical SwiftShader tables in `WINDWARD_PERFORMANCE.md` |

### 3.2 Incomplete (program targets)

| Gap | Why it matters | Phase |
| --- | --- | --- |
| No owned visual QA manifest / capture workflow in-repo | Cannot grade forest/seafloor/env without named shots | **1** |
| Seafloor geology beyond coverage gate | Coverage ≠ believable geology; sand deposits, shelves, eye continuity | **3** |
| Forest ecology beyond prototypes | Understory coherence, litter/soil read, no wildlife expansion | **2** |
| Env coherence across consumers | One world state; avoid second weather/wind clocks; more consumers | **4** (landed `7d76579`) |
| Tip `perf-bench` + performance baseline | Software matrix + empty real-GPU slots; `criticalGzip` WARN | **5** (landed `a577c42`) |
| Audio decoupling + listen table | Bed setTarget + AQ rows (ear UNVERIFIED on headless) | **6** (landed `21d9137`) |
| Acceptance rollup | Owner-gated Phase 7 report | **7** (in flight) |
| Stale Stage 1 “FAIL seafloor” docs | Mislead implementers if treated as tip truth | Docs hygiene (note in Phase 3/5) |

### 3.3 Redundant / stale (do not treat as tip authority)

| Doc | Issue |
| --- | --- |
| `docs/SEAFLOOR_VALIDATION.md` | Claims tip `6946a0a` **FAIL** and “no coverage gate” — **superseded by #162** on tip `e336017` |
| `docs/REALISM_ROADMAP.md` Stage board | Same pre-#162/#163 tip pins |
| `docs/PERFORMANCE_REPORT.md` / parts of `WINDWARD_MASTER_AUDIT.md` | Fingerprint `6946a0a` / health 24/24 — useful history, not current tip |
| README gallery tip label `426f8bf` | Older showcase stills; SwiftShader-labeled |
| Overnight store reports | Hints only; re-verify Origin/Pages |

Keep them as historical companions; **this file** is the Natural Systems Phase 0 authority for tip state at inspection time.

---

## 4. Performance risks (honest)

| Risk | Signal | Mitigation direction |
| --- | --- | --- |
| `criticalGzip` **245.6 / 250** WARN | ~4.4 KiB to target (tip `7d76579`) | Phase 5 baseline recorded; no fidelity cuts to “win” gzip |
| Main-thread heights + planting | Historical 1.0–1.9 s software | Phase 5; do not break determinism |
| Draw count / instance density | med ~380 draws (historical); forest 950–1700 | Cull/LOD already present; Phase 2/5 must not explode draws |
| Stream coarse plates | Residual if thresholds regress | Keep `seafloor-coverage-check` + stream thresholds |
| Boot compile (terrain/water/sky) | Dominates SwiftShader ready ~5s | Deferral already partial; real-GPU matrix before claiming wins |
| Capture/`?read` cost | Forces full frames; dyn scale off | Phase 1 harness must label adapter + preset |
| Tip re-bench | Landed in Phase 5 artifact on `7d76579` | Keep real-GPU slots empty until Mac/discrete |

**No fabricated GPU ms in this baseline.** Real-GPU matrix remains empty until Phase 5 evidence.

---

## 5. Missing evidence checklist

| Claim class | Present? | Required for PASS |
| --- | --- | --- |
| Health / coverage / mesh locks | Yes (25/25 this VM) | Re-run by independent verifier after each phase |
| Seafloor CPU twin (`seaFloorRock` ≡ ProcCPU) | Yes (Δ=0 in coverage check) | Keep green after Phase 3 edits |
| Seafloor WGSL numeric GPU↔CPU rock lock | **No** — octave/string mirror only | Optional Phase 3 harness; until then label **UNVERIFIED** |
| WGSL full gate on tip | Not re-run this Phase 0 docs pass | Required before any WGSL-touching phase lands |
| Mac / discrete-GPU stills for #162/#163 | **No** | Phase 1 harness + owner eye-check |
| Seafloor visual continuity | **UNVERIFIED** | Phase 3 + Phase 1 shots |
| Forest visual ecology | **UNVERIFIED** | Phase 2 + Phase 1 shots |
| Tip `perf-bench` on `e336017` | Superseded by tip `7d76579` Phase 5 baseline | Phase 5 |
| Audio listen table (`AUDIO_QUALITY.md`) | Rows filled; ear **UNVERIFIED** on headless | Phase 6 |
| Independent Grok review of this baseline | Pending | Before owner merge if owner requires |

---

## 6. File-level plan — Phases 1–6

One focused PR per phase. Cursor implements; Grok verifies; Jordan merges/Pages. Preserve FFT ocean, single-file build, deterministic gen.

### Phase 1 — Visual QA harness

**Deliverable:** capture workflow + `docs/visual-qa-manifest.md`.

| Touch (expected) | Do not |
| --- | --- |
| New script(s) under `source/` or `tools/` for named shots (reuse `?shot/?read/?cam/?vp`) | Rewrite ocean/FFT |
| `docs/visual-qa-manifest.md` (places Keys 1–8 + dive/forest/seafloor coords; adapter labeling; PASS rules) | Claim visual PASS from SwiftShader |
| Optional `media/visual-qa/` evidence dirs (immutable; no overwrite) | Auto-pass on pixel delta alone |
| Update `docs/VISUAL_REGRESSION.md` pointer → manifest | Expand wildlife |

**Acceptance sketch:** manifest lists every Natural Systems eye-check ID; harness reproduces stills on a stated adapter; SwiftShader runs marked **UNVERIFIED** for look.

### Phase 2 — Forest ecology (improve existing; **no wildlife expansion**)

| Touch (expected) | Do not |
| --- | --- |
| `source/world-gen.js` (anatomy / litter / understory / gaps) | New animal species / AI |
| `source/app.js` placement ecology only as needed | Stamp more identical prototypes without diversity locks |
| `source/shaders.js` forest floor / foliage read (minimal) | Opacity/blur/dither “hide defects” cheats |
| `source/world-gen-check.mjs`, `terrain-zone-check.mjs` lock updates | Drop mesh fingerprint discipline without new locks |
| Phase 1 shots for before/after | Touch `fish.js` wildlife |

**Acceptance sketch:** CPU locks green; named forest shots captured; no wildlife scope creep; size WARN not turned into silent fidelity cut.

### Phase 3 — Seafloor geology (improve existing; **coverage ≠ geology**)

| Touch (expected) | Do not |
| --- | --- |
| `source/island.js` `seaFloorRock` / bed composition | Flat/featureless fallbacks |
| `source/shaders.js` `seaFloorRockProc` / `seaBedProc` (keep structural mirror; add numeric GPU lock when feasible) | Rely on `uwSeabedShade` alone as “geology” |
| `source/app.js` CPU twin / skirt / stream thresholds | Rocks-on-plane as sole coverage |
| `source/seafloor-coverage-check.mjs`, `stream-check.mjs`, `underwater-check.mjs` | Break FFT ocean |
| Refresh stale `docs/SEAFLOOR_VALIDATION.md` to tip fingerprint | Self-sign Mac PASS |

**Acceptance sketch:** stronger multi-scale / regional geology with documented sand; coverage gate still PASS; Phase 1 seafloor shots; **CPU** twin lockstep held; do not claim WGSL numeric twin until a GPU↔CPU rock harness exists.

### Phase 4 — Environmental coherence

| Touch (expected) | Do not |
| --- | --- |
| `source/env-sim.js`, `env.js` | Second weather/wind clock |
| Consumers: `audio.js`, `birds.js`, plants wind, ocean/shore coupling as already patterned | Redesign sky from scratch |
| `source/env-sim-check.mjs` (+ extend if new fields) | Silent desync of capture vs live hooks |

**Acceptance sketch:** one shared env snapshot drives listed consumers; checks prove capture ≡ live; Phase 1 shots under matched `tod`/`wx`.

### Phase 5 — Performance + `docs/performance-baseline.md`

| Touch (expected) | Do not |
| --- | --- |
| Run/save `perf-bench` on tip; document adapter | Invent discrete-GPU ms from SwiftShader |
| `docs/performance-baseline.md` (software + real-GPU matrix slots) | Raise budget caps without owner |
| Targeted drain fixes (`perf-drain.js`, cull, deferral) if measured | Cut living content to chase FPS/gzip |
| Reconcile `WINDWARD_PERFORMANCE.md` / Stage 1 stubs as historical | Merge without before/after evidence |

**Acceptance sketch:** tip fingerprint + immutable bench artifacts; `criticalGzip` status honest; any claimed win has before/after on same preset/host.

### Phase 6 — Audio decoupling (no redesign; listening QA required)

| Touch (expected) | Do not |
| --- | --- |
| `source/audio.js` / `audio-mix.js` decoupling from frame hitch points | Stock SFX pack / score rewrite |
| Keep env-sim bed inputs | Claim immersion from mix-check alone |
| Fill `docs/AUDIO_QUALITY.md` listen table (AQ-01…) | Skip listener identity / date |

**Acceptance sketch:** mix/graph locks remain green; listen rows filled by a named listener; immersion claims only with listen evidence.

### Phase 7 (out of Phase 0 plan detail) — `docs/natural-systems-acceptance-report.md`

Owner-gated final rollup after Phases 1–6 + independent verification.

---

## 7. Phase 0 acceptance criteria (this document)

1. Tip SHA, Pages SHA-256, build id, and health **25/25** recorded from a fresh inspection (not overnight alone).  
2. Inventory covers world-gen / island / fish / shaders / bench / stream / gates / CI / capture.  
3. Explicit **works / incomplete / redundant / perf risks / missing evidence**.  
4. File-level plan for Phases **1–6** with preserve constraints.  
5. **No** Phase 1+ product code in the Phase 0 PR.  
6. No fabricated visual or real-GPU claims; SwiftShader labeled where relevant.  
7. Independent verifier (Grok) can challenge any row without needing implementer reinterpretation.

---

## 8. Commands used this inspection

```bash
git fetch origin main && git pull origin main
git rev-parse HEAD   # e3360171b26f078627567ef077d016ac2c0979ba
sha256sum index.html # 148601ba6e59e5a19eaf5531a050762477bd69add4b03eb28392d33d340eb06d
node source/build.mjs
node source/health-gate.mjs   # 25/25
# Pages: curl live index.html → matching SHA-256
```

`wgsl-gate.mjs` (full load) and `perf-bench.mjs` were **not** re-run in this docs-only Phase 0 pass — tracked as missing evidence for later phases.
