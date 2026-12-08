# Natural Systems — Acceptance report (Phase 7 / WSR-224)

**Status:** Engineering rollup ready for **owner gate**.  
**Overall visual / Mac / immersion:** **UNVERIFIED** — this report does **not** self-approve look, ear immersion, or discrete-GPU frame time.  
**Tip (Origin `main` at rollup):** `21d9137832485b4bc2f547c8fe70b3b3e5888ccd`  
**Pages tip:** `de4af412869e12704e90d2c186e8681d8ec5b030`  
**Product SHA-256:** `c9919e827c852d47a28c5b27e5bb0696585f89a532fe6c3a38bd614724dc0e2f`  
**Build id:** `46440ad39941a3ba`  
**criticalGzip:** 245.6 KiB **WARN**  
**Live:** https://jordanz00.github.io/Windward/  
**Recorded:** 2026-12-08 (America/New_York)

Authority for program framing: [`docs/natural-systems-baseline.md`](natural-systems-baseline.md).  
AEI: implementer ≠ verifier; Grok challenge records live under the Project agent store `internal/natural-systems-phase*-grok*.md`.

---

## 1. Phase landings (FF Origin + Pages; never merge API)

| Phase | Track | Origin tip | Pages tip | Product SHA-256 | Grok | Visual |
| --- | --- | --- | --- | --- | --- | --- |
| 2 Forest ecology | WSR-218 | `dff0d1b` | (superseded by later remirrors) | (historical) | PASS | UNVERIFIED |
| 3 Seafloor geology | WSR-219 | `4d9b44c` | `6163479` | `751342d8…ba258` | PASS (re-challenge) | UNVERIFIED |
| 4 Env coherence | WSR-221 | `7d76579` | `9a5ba31` | `3faaaf75…651f74` | PASS | UNVERIFIED |
| 5 Perf baseline | WSR-222 | `a577c42` | `9ac5a0e` | unchanged vs Phase 4 | PASS | UNVERIFIED / real-GPU unmeasured |
| 6 Audio decoupling | WSR-223 | `21d9137` | `de4af41` | `c9919e82…0e2f` | PASS (re-challenge) | Immersion UNVERIFIED |
| 7 Acceptance | WSR-224 | this PR | — | docs only | pending | N/A |

Photorealism P0-A/B/C interleaved on Origin `main` during the campaign; Natural Systems phases serialized around them per founder order.

---

## 2. Evidence by phase (CPU / docs)

### Phase 2 — Forest ecology
Understory / litter / form locks in world-gen + terrain-zone; soft-form fallback banned. Look **UNVERIFIED**.

### Phase 3 — Seafloor geology
Terraces + far macro fade + dense rim; 10 m coverage first-class; CPU twin Δ=0 held. WGSL numeric twin **UNVERIFIED**. Look **UNVERIFIED**.

### Phase 4 — Env coherence
`env-sim` schemaVersion **2** (`sunY`); insects/birds/fish via hooks; once-per-frame `envSimCapture`; capture≡live gated. No second weather clock. Look **UNVERIFIED**.

### Phase 5 — Performance baseline
Immutable artifact [`docs/artifacts/perf-bench-7d76579-headless-read.json`](artifacts/perf-bench-7d76579-headless-read.json). Adapter documented in [`docs/performance-baseline.md`](performance-baseline.md). SwiftShader only; real-GPU slots empty. No claimed FPS wins. Look / GPU ms **UNVERIFIED**.

### Phase 6 — Audio decoupling
Bed `setTargetAtTime` + air AudioParam ease; env-sim mix retained; [`docs/AUDIO_QUALITY.md`](AUDIO_QUALITY.md) AQ-01…04 named + dated **UNVERIFIED**. No immersion claim. No stock SFX.

### Phase 7 — This report
Docs rollup only. Owner decides whether Natural Systems campaign is accepted as foundation complete.

---

## 3. Gates at tip `21d9137`

| Gate | Result |
| --- | --- |
| `health-gate` | **25/25** (implementer; re-verify on PR) |
| `env-sim-check` | passed (Phase 4 locks) |
| `audio-mix-check` / `audio-graph-check` | passed (Phase 6) |
| `build --check-repro` | REPRO OK `46440ad39941a3ba` |
| Budget | criticalGzip **WARN** 245.6 / 250 KiB |

---

## 4. Explicit non-claims

- Not a Mac / discrete-GPU visual acceptance.  
- Not seafloor WGSL numeric twin PASS.  
- Not audio immersion PASS.  
- Not real-GPU frame-time matrix fill.  
- Not “ecosystem done worldwide forever” bar.  
- Implementer does **not** approve this report as owner acceptance.

---

## 5. Owner checklist

- [ ] Read this rollup + Phase 0 baseline  
- [ ] Optional: Mac eye pass on forest / seafloor / env shots  
- [ ] Optional: fill AQ listen PASS/FAIL with human ear  
- [ ] Optional: `--mode perf` real-GPU matrix rows  
- [ ] Decide: accept Natural Systems Phases 2–6 as foundation / request residuals  

Tracked: WSR-224 / WSR-215.
