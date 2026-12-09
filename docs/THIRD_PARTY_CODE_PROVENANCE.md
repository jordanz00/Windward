# Third-Party Code Provenance — Abyssal Garden (draft)

**Status:** research draft (Agent A). Distinguishes **idea-level adaptation already in Windward** from **future code lifts** (none in this PR).  
**Upstream project:** [Noniv/abyssal-garden](https://github.com/Noniv/abyssal-garden)  
**Live demo:** https://noniv.github.io/abyssal-garden/  
**License:** MIT  
**Copyright:** Copyright (c) 2026 **Maksymilian Dendura**  
**License text:** upstream `LICENSE` (MIT permission + warranty disclaimer).  
**Inspected:** 2026-12-07 shallow clone; Agent B notes tree `a596354eff400d458bc2aeb9bdf5e0a9734b2bcf`.

Any **substantial portion** of AG source copied or line-derived into Windward must preserve the copyright notice and permission notice per MIT.

---

## 1. This PR

| Action | Status |
| --- | --- |
| Docs citing AG algorithms / paths | Yes — research only |
| AG files copied into `source/` or `index.html` | **No** |
| Pages publish | **No** |
| NOTICE / LICENSE fragment embedded in product bundle | N/A until code lift |

---

## 2. Already adapted (idea / inspired — not a verbatim module import)

Independent reimplementations or clearly commented inspiration. **Not** a substitute for NOTICE if future edits become line-derived.

| Windward artifact | Relationship to AG | Notes |
| --- | --- | --- |
| `source/world-gen.js` Scatter cell-sort (~L1231+) | Idea adapt — “Abyssal Garden cell-sort idea” | XZ prefix-sum cells; Windward sizes (`SC_N=32`, `SC_CW=35`) |
| `source/app.js` timestamp-query + MAP_READ ring | Pattern adapt — comments cite AG GPU timing | Plus Windward pass query set / `perf-drain.js` honesty |
| `source/app.js` `dynScale` + `source/scale.js` | Related adaptive resolution | FPS/pace centric; AG persist+GPU-ms band still open |
| `source/audio.js` UW rush + bubble bursts; `app.js` swim rush | Tagged Abyssal cues | Windward ecological graph otherwise distinct |
| `source/bench.js` | “Abyssal Garden–style” MIT-inspired bench | Dev tooling |
| `source/underwater.js` `makeUwVegMesh` species 6 + fern groves | Look **reimplement** (long arched fronds / pinnae; AG type 2–4 palettes) | Windward `uwVeg` scatter + FFT sway; **no** AG leaf strip import / no AG water |

---

## 3. Not imported (explicit non-provenance)

| AG material | Disposition |
| --- | --- |
| `W_DENS` density compute / full grid | **reject** wholesale; pocket **reimplement** only if CEO later |
| `surfaceNets` from `math.js` | **reimplement** owned util if needed — do not paste without NOTICE |
| `W_WATER` / `caus()` / `W_SURF` water | **reject** — no second water; keep FFT |
| AG audio pad/chime/whale content | **reject** |
| AG kelp leaf meshes / world set pieces (verbatim) | **reject** visual clone — fern look is independent reimplement in `underwater.js` |
| Minified `index.html` blob | **reject** embed |

---

## 4. Future lift checklist (if CEO + H+I approve code)

1. Record exact upstream commit SHA + files + line ranges.  
2. Classify: verbatim / modified / independent reimplementation.  
3. Add copyright notice to file header or `NOTICE` as appropriate.  
4. Update this table with PR link + AEI evidence id.  
5. Never silently overwrite Windward LICENSE authorship lines.

---

## 5. Related Windward license

Windward product tree carries its own MIT (`LICENSE` — Copyright (c) 2026 Windward contributors). AG copyright is **additional** for AG-derived portions only; it does not replace Windward authorship for unrelated code.

---

## 6. Change log

| Date (America/New_York) | Event |
| --- | --- |
| 2026-12-07 | Draft opened — docs-only; MIT © Maksymilian Dendura recorded; already-adapted deltas listed per Independent B |
