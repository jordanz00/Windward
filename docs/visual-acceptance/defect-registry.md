# Visual defect registry

Companion to [`beauty-board.md`](beauty-board.md). Rank defects that ruin Mac first-glance beauty. **Active beauty lane: max 3 open defects.** Product pixel work owns fixes; this file only tracks them.

## Severity

\[
S = 0.35 I + 0.25 F + 0.20 V + 0.20 P
\]

| Factor | Meaning | Scale |
| --- | --- | --- |
| **I** | First-impression damage (0–1) | How hard it hits in the first 60s on BB-01 / primary lane |
| **F** | Frequency / screen coverage (0–1) | How often / how much of frame |
| **V** | Violation of place-belief (0–1) | Flat bed, haze leaves, fake water, etc. |
| **P** | Persistence after motion (0–1) | Still broken when the camera or sim moves |

Record **S** to two decimals. Higher = fix sooner. Evidence must be a real Mac (or discrete GPU) still path — never fabricated.

## Active lane (max 3)

| ID | Scenario | Evidence | I | F | V | P | S | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| VD-F01 | Forest LOD pop / crown flicker on move (BB-02) | SwiftShader BB-02/03 + approach/retreat + storm wind strip in `media/visual-qa/forest-return-20261208T192022Z/` — **UNVERIFIED**; Mac required for PASS | 0.90 | 0.70 | 0.75 | 0.95 | 0.83 | **Active fix lane / RETURN re-challenge.** Density+SSS+wind amps + floor fill; motion both dirs (40–200 m). |
| VD-F02 | Eye-coast wet-sand / water-land seam (BB-04) | **NEED MAC** | 0.85 | 0.55 | 0.80 | 0.70 | 0.74 | Parked — next after forest LOD. |
| VD-F03 | Under-canopy crushed blacks (BB-02/03) | **NEED MAC** | 0.75 | 0.60 | 0.70 | 0.65 | 0.69 | Parked — lighting bounce; do not parallel with LOD. |

When Mac stills land, fill at most **three** active rows. Park the rest under backlog. Severity rows above are **first-glance engineering ranks** pending Mac evidence — SwiftShader stills cannot upgrade look labels.

## Backlog

| ID | Scenario | Evidence | I | F | V | P | S | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| VD-001 | Foliage / leaves (BB-02/03) | Pending Mac | — | — | — | — | — | Known haze history (#152); Mac eye still open — see store `docs/visual-defect-registry.md` |

## Closed

| ID | Scenario | Resolution | SHA / PR |
| --- | --- | --- | --- |
| — | — | — | — |
