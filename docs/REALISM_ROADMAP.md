# Realism Roadmap (Stage 1 stub)

Companion to [`WINDWARD_MASTER_AUDIT.md`](WINDWARD_MASTER_AUDIT.md).  
Product objective: ultimate procedural living island (Jordan 2026-12-07). **Believable world first; richer second; faster throughout.**

This file is a Stage 1 outline. It is **not** a visual, audio, or Mac GPU sign-off.

## Priority order (founder)

1. Permanent continuous rocky seafloor everywhere  
2. Trees + forest ecology  
3. Real animal behavior on real geometry  
4. Environmental coherence (one world state)  
5. Graphics + performance together  

## Stage board

| Stage | Theme | Tip status (`6946a0a`) | Next honest fill |
| --- | --- | --- | --- |
| 1 | Master audit | This docs lane | Keep claims tied to measured tip |
| 2 | Architecture / quality | PEA + ER backlog open | Measured `app.js` seams only |
| 3 | Terrain geology (land) | Multi-scale beds present; not “done geology” | After seafloor P0 |
| 4 | Permanent rocky seafloor | **NOT MET** — see [`SEAFLOOR_VALIDATION.md`](SEAFLOOR_VALIDATION.md) | Active implementer lane |
| 5 | Trees / veg | #152 geometric cutouts landed; haze GPU review open | Species templates + wind via env-sim |
| 6 | Wildlife habitat | Birds read env-sim; perch/land/fly incomplete | Habitat on real geometry |
| 7 | Aquatic ecology | Fish/reef present; bed geology gap dominates | After rocky seafloor |
| 8 | Env sim | P0 hooks landed (#159) | More consumers; no second weather clock |
| 9 | Audio quality | Mix/graph locks green; no listen suite | [`AUDIO_QUALITY.md`](AUDIO_QUALITY.md) |
| 10 | Ocean / atmosphere | FFT + shore + storms present | Preserve identity; GPU eye-checks |
| 11–12 | WebGPU / startup | Software baselines only | Real-GPU matrix first |
| 13 | Full validation | Unverified | Visual + audio + hardware |

## Explicit non-goals for early stages

- No downloadable env assets.  
- No replacing FFT ocean or procedural audio identity with generics.  
- No fidelity cuts to “win” gzip/FPS ([`MAXIMUM_EFFICIENCY_AUDIT.md`](MAXIMUM_EFFICIENCY_AUDIT.md) / PR #160).  
- Prefer few convincing species in a coherent world over many placeholders.
