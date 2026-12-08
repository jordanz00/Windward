# Audio Quality (Stage 1 stub)

Companion to [`WINDWARD_MASTER_AUDIT.md`](WINDWARD_MASTER_AUDIT.md).

**Preserve:** Windward procedural audio identity (surf, wind, wildlife, weather beds + generative score). No stock SFX pack replacement.

## Automated locks (not listen tests)

| Check | In health-gate? | What it proves |
| --- | --- | --- |
| `audio-mix-check` | Yes | `wwAudioMix` level identities / weather scaling |
| `audio-graph-check` | Yes | Fake AudioContext graph shape / rates |
| `ambient-audio-verify` / `audio-fix-verify` | No (manual CDP) | Optional; not in 24/24 |

## Tip wiring

- #159 feeds beds through `envSimHooks()` / `envSimWindAt` (same sea/gust as waves/plants).  
- Mix identity checks still required green after any audio change.

## Listen-test backlog (empty until run)

| ID | Scene | Weather | Pass/fail | Listener | Date |
| --- | --- | --- | --- | --- | --- |
| AQ-01 | Shore Key 1 | Clear trade | — | — | — |
| AQ-02 | Canopy | Rain | — | — | — |
| AQ-03 | Underwater | Clear | — | — | — |
| AQ-04 | Storm | Heavy | — | — | — |

Efficiency note: buffer/voice reuse is `ME-A-07` / `ME-P2-05` — must keep mix identity.
