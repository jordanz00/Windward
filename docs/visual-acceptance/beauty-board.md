# Windward beauty board (Mac GPU)

**Purpose:** Fixed first-glance scenarios for visual progress. Progress = Mac A/B stills against this board, not PR count.  
**Hardware:** Owner Mac GPU only (e.g. M1 Pro). SwiftShader / CI / headless ≠ look evidence. **Never fabricate Mac captures.**  
**Harness:** Prefer queries from [`../visual-qa-manifest.md`](../visual-qa-manifest.md) / `source/visual-qa-manifest.json`. Pin **commit SHA** on every still.  
**Defaults (unless scenario overrides):** `q=high`, `dyn=0`, `t=2.5`, `rf=8`, resolution **1920×1080** (acceptance) or **960×540** (quick), world/plant seeds fixed in source (no query override).

Store evidence under a **new** immutable folder, e.g. `media/visual-qa/beauty-<shortsha>-mac/`. Do not overwrite prior runs.

---

## Owner Mac captures required (checklist)

Capture **before** (current Pages/tip) and **after** (candidate tip) for each BB row when judging a visual change. Label adapter vendor/device + SHA. Leave blank until real Mac PNGs exist.

| ID | Scenario | Framing | TOD / wx | Status |
| --- | --- | --- | --- | --- |
| BB-01 | Island first impression | `vp=3` | `tod=15.8` `wx=clear` | **NEED MAC** |
| BB-02 | Forest canopy | `at=-126,-8,95,-12,1.7` (NS-F02) | `tod=15.8` `wx=clear` | **NEED MAC** |
| BB-03 | Forest floor | `at=-50,-60,40,-28,1.55` (NS-F03) | `tod=15.8` `wx=clear` | **NEED MAC** |
| BB-04 | Shoreline breaking waves | `vp=1` | `tod=15.8` `wx=clear` | **NEED MAC** |
| BB-05 | Shallow underwater | `vp=6` | `tod=15.8` `wx=clear` | **NEED MAC** |
| BB-06 | Deep seafloor | `at=320,-200,30,-35,-8.5` (NS-S04) | `tod=15.8` `wx=clear` | **NEED MAC** |
| BB-07 | Golden hour | `vp=3` | `tod=18.2` `wx=clear` | **NEED MAC** |
| BB-08 | Overcast | `vp=3` | `tod=15.8` `wx=overcast` (or nearest storm/soft sky) | **NEED MAC** |

---

## Capture instructions (Mac)

1. Open live Pages or local build on **Chrome/Safari with real WebGPU** (not software).  
2. Enter shot mode with the scenario query (`?shot=1&read&rf=8&q=high&dyn=0&t=2.5` + `vp=` / `at=` + `tod=` + `wx=`).  
3. Wait for stable load; confirm no pipeline errors.  
4. Save still + note: scenario ID, full URL/query, commit SHA, GPU adapter, resolution, quality.  
5. File under a new `media/visual-qa/…` run dir (or owner-held folder until committed).  
6. Grade first 60 seconds: believable place vs engine demo. Log defects in [`defect-registry.md`](defect-registry.md).

**Hard rule:** No invented PNGs, no SwiftShader labeled as Mac, no “looks fine” without a still.
