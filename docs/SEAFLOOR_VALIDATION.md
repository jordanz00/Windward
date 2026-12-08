# Seafloor Validation (Stage 1)

Companion to [`WINDWARD_MASTER_AUDIT.md`](WINDWARD_MASTER_AUDIT.md) §4.  
Permanent requirement: living-world ultimate realism / ultimate procedural island directives.

## Requirement (non-negotiable)

Continuous rocky underwater terrain everywhere the ocean floor exists (shallow → abyss, near → far, all streamed chunks).  

**Forbidden:** smooth/flat/featureless unfinished bed; plane fallbacks; rocks-on-plane alone; LOD that erases geology.  
**Allowed:** documented sand deposits with surrounding geological context.

## Tip status (`6946a0a`): FAIL vs requirement

| Check | Result | Evidence |
| --- | --- | --- |
| Continuous rocky heightfield | **FAIL** | Open-floor 16 m ranges often &lt; 1.2 m (`coastHeight` mild fbm) |
| Shading ≠ geology | **FAIL if used as proof** | `uwSeabedShade` does not move vertices |
| Instance rocks as coverage | **FAIL** | `makeSeaBoulder` / `plantUnderwaterWorld` sparse on plane |
| Far bed rocky character | **FAIL** | `seaBedProc` smooth roll; CPU mound⁴ vs WGSL mound² drift |
| Coverage / flat-fallback gate | **MISSING** | No `seafloor-coverage-check` on tip |
| Stream dive fine LOD | Mitigation only | Still plates if bed range tiny |

Sampled open-floor relief (Stage 1, tip `coastHeight`):

| (x,z) | 16 m range (m) |
| --- | ---: |
| (400, 50) | 0.603 |
| (150, 150) | 0.462 |
| (100, 0) | 0.686 |
| (450, −150) | 1.018 |

## Future automated gate (proposed — not on tip)

`source/seafloor-coverage-check.mjs` (seafloor lane owns implementation):

1. Reject OOB / sentinel flat misuse where skirt should carry geology.  
2. Assert minimum multi-scale relief bands by depth region (rocky shelves vs documented sand).  
3. Assert WGSL `seaBedProc` and CPU twin stay in lockstep.  
4. Assert stream coarse path cannot classify mild rock as “flat deep” plate-eligible incorrectly.  
5. Wire into `health-gate.mjs`.

## Manual GPU checklist (Jordan)

- [ ] Lagoon / reef / mid-shelf / trench / abyss from multiple bearings  
- [ ] No featureless plains between authored macros  
- [ ] Distant skirt still reads rocky at lower density  
- [ ] Sand only where documented  

Implementer must **not** self-sign Mac GPU acceptance.
