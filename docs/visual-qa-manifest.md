# Windward Natural Systems — Visual QA Manifest (Phase 1)

| | |
| --- | --- |
| Program | Natural Systems |
| Phase | **1 — deterministic visual QA harness** (no forest/seafloor product rewrites) |
| Machine manifest | [`source/visual-qa-manifest.json`](../source/visual-qa-manifest.json) (`schemaVersion: windward.visual-qa/1`) |
| Capture tool | [`source/visual-qa-capture.mjs`](../source/visual-qa-capture.mjs) |
| Evidence root | [`media/visual-qa/`](../media/visual-qa/) (immutable run folders) |
| Labels | **PASS** / **CONDITIONAL** / **RETURN** / **UNVERIFIED** |
| Companion | [`VISUAL_REGRESSION.md`](VISUAL_REGRESSION.md) (Stage 1 stub → points here) |

**Hard rule:** SwiftShader / headless / software stills are **UNVERIFIED** for look. Mac or discrete-GPU eye-check is required before any visual **PASS**. Pixel delta alone never auto-passes. No fabricated Mac captures.

Phase 1 delivers the harness + named shots only. Forest ecology (Phase 2) and seafloor geology (Phase 3) grade against these IDs later.

---

## 1. Determinism contract

Every still records (and the harness pins):

| Field | Source | Notes |
| --- | --- | --- |
| Camera | `vp=` (Places keys) or `at=x,z,yawDeg,pitchDeg,height` / `cam=` | Reuses app capture surface in `app.js` |
| TOD | `tod=15.8` (`ENV_H0` afternoon) | Captures freeze hour/weather unless `flow` |
| Weather | `wx=clear` | |
| Sim clock | `t=2.5` | |
| Quality | `q=high` (acceptance) / `q=low` (software smoke) | Dyn scale off (`dyn=0`) |
| Resolution | **960×540** via CDP device metrics | Override with `--width/--height` |
| World / plant seed | Fixed in source (`island.js` coast; plant `mulberry32(0x51A7C0DE)`) | **No query override** — pin commit SHA |
| Renderer | Adapter vendor/device from GPU hook | Software → look **UNVERIFIED** |
| Commit SHA | `git rev-parse HEAD` written into `RUN.json` + per-shot meta | Dirty tree flagged |

Entry always uses `?shot=1&read&rf=8` so the page enters the capture path (menu hidden, offscreen readback), then `vp` / `at` / `cam` place the eye.

---

## 2. Suites

| Suite | IDs | Purpose |
| --- | --- | --- |
| `places` | NS-P01…P08 | Keys 1–8 / `nShots` reference cameras |
| `forest` | NS-F01…F04 | Natural Systems forest eye-checks |
| `seafloor` | NS-S01…S06 | Dive / bed geology eye-checks |
| `natural` | F + S | Default Phase 1 grading set |

### Places (keys 1–8)

| ID | Key | Subject |
| --- | ---: | --- |
| NS-P01 | 1 | Palm Beach |
| NS-P02 | 2 | Lagoon bank / horseshoe |
| NS-P03 | 3 | Island from above |
| NS-P04 | 4 | Lagoon level |
| NS-P05 | 5 | Offshore |
| NS-P06 | 6 | Coral garden / outer reef |
| NS-P07 | 7 | Forest headland clearing |
| NS-P08 | 8 | The wreck |

### Forest (Phase 2 grading targets)

| ID | Framing | Eye-check |
| --- | --- | --- |
| NS-F01 | `vp=7` | Headland clearing → sea; canopy edge |
| NS-F02 | `at=-126,-8,95,-12,1.7` | Interior canopy + gap/clearing band |
| NS-F03 | `at=-50,-60,40,-28,1.55` | Forest floor / litter pitch |
| NS-F04 | `at=-170,20,100,-8,1.65` | Coastal forest fringe (habitat edge) |

### Seafloor (Phase 3 grading targets; links VR-01)

| ID | Framing | Eye-check |
| --- | --- | --- |
| NS-S01 | `vp=6` | Outer reef coral sit on heightfield |
| NS-S02 | `at=210,-40,-150,-18,-2.2` | Reef shelf rocky relief |
| NS-S03 | `at=250,18,-90,-25,-8` | Reef wall drop |
| NS-S04 | `at=320,-200,30,-35,-8.5` | Deep basin bed |
| NS-S05 | `at=120,10,-120,-20,-1.8` | Lagoon sand vs rock ring |
| NS-S06 | `vp=8` | Wreck scour / deep flank |

Coords for S02/S04/S05 align with `seafloor-coverage-check` sample sites. Underwater `at=` uses **negative height = absolute world Y**.

---

## 3. Workflow

```bash
# Validate machine manifest (no browser)
node source/visual-qa-capture.mjs --validate

# List shots / print queries
node source/visual-qa-capture.mjs --list
node source/visual-qa-capture.mjs --suite natural --dry-run

# Software smoke (this VM / CI): always UNVERIFIED for look
node source/build.mjs
node source/visual-qa-capture.mjs --suite natural --q low \
  --out media/visual-qa/ns-p1-<shortsha>-swiftshader

# Mac / discrete GPU acceptance attempt (still needs human eye before PASS)
node source/visual-qa-capture.mjs --suite natural --real-gpu --q high \
  --out media/visual-qa/ns-p1-<shortsha>-mac
```

**Immutability:** `--out` must be a **new** directory. Existing run folders are refused (AEI: corrections = new records, never overwrite).

Each run writes:

```
media/visual-qa/<runId>/
  RUN.json           # commit, adapter, lookLabel, shot results
  NS-F01.png         # when capture succeeded
  NS-F01.json        # per-shot query + sha256 + label
  …
```

Manual Mac captures (Safari/Chrome UI) are fine if they use the same query strings from `--dry-run` and fill the same meta fields; do not invent PNGs.

---

## 4. Label policy

| Label | When |
| --- | --- |
| **UNVERIFIED** | No still; SwiftShader/software; read timeout; adapter unknown |
| **PENDING_EYE** | Hardware adapter captured still; human review not done |
| **PASS** | Named human (usually Jordan) eye-checks the still on Mac/discrete GPU against the eye column |
| **CONDITIONAL** | Mostly right with documented residual (link Grok red-team IDs) |
| **RETURN** | Blocks the phase claim (e.g. floating coral, flat bed sold as rock) |

Harness never emits **PASS**. Implementers do not self-approve look.

---

## 5. Phase 1 acceptance criteria

1. `docs/visual-qa-manifest.md` + `source/visual-qa-manifest.json` checked in on a feature branch from tip after Phase 0 (`docs/natural-systems-baseline.md` present).  
2. Harness reuses `?shot/?read/?vp/?at/?tod/?wx/?q` — no ocean/FFT rewrite, no wildlife expansion, no Phase 2/3 product edits.  
3. Forest + seafloor Natural Systems IDs listed with fixed camera / TOD / seed policy / quality / resolution / renderer / commit fields.  
4. Places keys 1–8 included as reference suite.  
5. Evidence path policy: immutable run dirs under `media/visual-qa/`.  
6. Software captures (if any) labeled **UNVERIFIED**; no fabricated Mac stills.  
7. `docs/VISUAL_REGRESSION.md` points here.  
8. No merge / Pages in this phase — owner (Jordan) only after Grok verify.

---

## 6. Out of scope (later phases)

- Phase 2 forest ecology product changes  
- Phase 3 seafloor geology product changes  
- Auto pixel-diff CI pass/fail  
- Performance baseline (`docs/performance-baseline.md` = Phase 5)  
- Audio listen QA (Phase 6)
