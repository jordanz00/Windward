# Audio Quality

Companion to Natural Systems Phase 6 (WSR-223) and [`WINDWARD_MASTER_AUDIT.md`](WINDWARD_MASTER_AUDIT.md).

**Preserve:** Windward procedural audio identity (surf, wind, wildlife, weather beds + generative score). No stock SFX pack replacement.

## Automated locks (not listen tests)

| Check | In health-gate? | What it proves |
| --- | --- | --- |
| `audio-mix-check` | Yes | `wwAudioMix` level identities / weather scaling |
| `audio-graph-check` | Yes | Fake AudioContext graph shape / rates; bed `setTargetAtTime` + air ease |
| `ambient-audio-verify` / `audio-fix-verify` | No (manual CDP) | Optional; not in health-gate |

## Tip wiring (Phase 4 + 6)

- Beds still fed from once-per-frame `envSimCapture` / `envSimWindAt` (same sea/gust as waves/plants).  
- Phase 6: ocean/insect bed gains use `AudioParam.setTargetAtTime` in `app.js`; air textures ease in `audio.js` — no redesign, no second climate.  
- Mix identity checks must stay green after any audio change.

## Listen-test table

Immersion / ear-quality claims require a named human listener on real audio output. This Cloud VM is **headless** — rows below are filled for Phase 6 process completeness and stay **UNVERIFIED**.

| ID | Scene | Weather | Pass/fail | Listener | Date (America/New_York) |
| --- | --- | --- | --- | --- | --- |
| AQ-01 | Shore Key 1 | Clear trade | **UNVERIFIED** | Cursor Cloud Agent (headless; no ear QA) | 2026-12-08 |
| AQ-02 | Canopy | Rain | **UNVERIFIED** | Cursor Cloud Agent (headless; no ear QA) | 2026-12-08 |
| AQ-03 | Underwater | Clear | **UNVERIFIED** | Cursor Cloud Agent (headless; no ear QA) | 2026-12-08 |
| AQ-04 | Storm | Heavy | **UNVERIFIED** | Cursor Cloud Agent (headless; no ear QA) | 2026-12-08 |

**Immersion: not claimed.** Owner / Mac listen still required before any PASS on ear quality.

Efficiency note: buffer/voice reuse is `ME-A-07` / `ME-P2-05` — must keep mix identity.
