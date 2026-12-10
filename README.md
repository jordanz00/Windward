# Windward

A tropical island in the browser, drawn with WebGPU.

Walk the beach, swim, or fly. Coast, weather, plants, and sound are generated when the page opens. One HTML file: no images, models, or audio files.

In the same spirit as [Abyssal Garden](https://github.com/Noniv/abyssal-garden): one self-contained page, no engine, everything procedural.

**[Try it in your browser](https://jordanz00.github.io/Windward/)** · Best in Chrome. Also runs in Edge, and on a phone at Low detail. Free, MIT license.

**Latest update:** [Dec 4, 2026 — how Windward has evolved since first release](docs/updates/2026-12-04-evolution.md) · Studio operating documents: [OPERATIONS/](OPERATIONS/).

![Lagoon shallows under passing clouds](media/lagoon.jpg)

## Try it

Open the [live page](https://jordanz00.github.io/Windward/), or clone the repo and open `index.html` in Chrome. WebGPU needs a normal browser context; if a local file open fails, serve the folder:

```bash
python3 -m http.server 4177
```

Wait until **Enter** appears, then press Enter or click it. You start on the beach. The mouse looks; `W` `A` `S` `D` or arrows move. Click the picture if look is not locked. **Places** (`1`–`8`) changes the view and leaves the weather and the hour alone. `Shift`+`1`–`6` goes to six places on the island. **Fly** (`F`) leaves the ground. **Watch** (`C`) hides the controls.

| | |
|---|---|
| Look | Mouse. Click the picture if it is not looking. Esc releases |
| Move | `W` `A` `S` `D` or arrows. Shift runs. Space jumps |
| Water | Step in to swim. `Q` dives, Space rises. Click or tap the water |
| Places | `1`–`8` change the view. Key `8` is the wreck. Weather and the hour stay. Shift+`1`–`6` are six places |
| Fly | `F`. `W` follows your look. Space up, `Q` down |
| Watch | `C` hides the controls. Esc brings them back |
| Hour | Hour menu, or `T`. Shift+`T` steps back |
| Weather | Weather menu, or `R`. Shift+`R` steps back |
| Sound | `N` music · `X` effects · `M` mute · `[` `]` music level |
| Frame time | `H` — FPS, CPU/GPU ms when available |
| Bench | `B` times a fly-through. `G` flies the same path |
| Menu | Esc releases the mouse, then opens the card |

On a phone, drag to look and tap the water. **Walk** puts you on foot. **Menu** brings the card back.

Low, Medium, and High are the same island with less or more detail. The choice is remembered; a failed load steps down one level.

Step into the water to swim; hold `Q` to dive. `Shift+6` stands you by a coral head. `F` leaves the ground.

| | |
|---|---|
| ![Palm Beach at golden hour](media/beach.jpg) | ![Coral garden under the surface](media/coral.jpg) |

## Gallery

Real frames from the running app — UI hidden, no AI art.

### Current tip (`426f8bf` · [#72](https://cursor.com/codebase/jordan-zabady/windward-8148/pull/72))

Viewpoints from this build, labeled with the version. SwiftShader GPU `__png` readbacks, not a discrete-GPU review.

![Cinematic viewpoints build 426f8bf](media/readme-showcase/cinematic-views.jpg)

| Beach eye | Shore wash | Storm |
|---|---|---|
| ![Palm Beach eye level](media/readme-showcase/beach-eye.jpg) | ![Shore wash](media/readme-showcase/beach-wash.jpg) | ![Beach thunderstorm](media/readme-showcase/beach-storm.jpg) |

### First build → current

Side-by-side with early visitor stills from `media/before/`.

![First build vs current showcase](media/readme-showcase/before-after-showcase.jpg)

| Palm Beach | Coral garden |
|---|---|
| ![Palm Beach before after](media/readme-showcase/before-after-beach.jpg) | ![Coral before after](media/readme-showcase/before-after-coral.jpg) |

### Places & skies

![Nine places and skies](media/nine-views.jpg)

| Thunderstorm | Night | Sunset |
|---|---|---|
| ![Beach thunderstorm](media/storm.jpg) | ![Moonlit lagoon](media/night.jpg) | ![Offshore at sunset](media/sunset.jpg) |

| Cliff overlook | Forest light |
|---|---|
| ![Cliff overlook under clouds](media/cliff.jpg) | ![Shafts under the canopy](media/forest.jpg) |

Individual views also live in `media/views/`. Build-labeled tip stills are under `media/readme-showcase/` (`capture-meta.json`). Early visitor stills remain in `media/before/` for comparison.

## What is in the page

- **Island.** Fixed-seed coast with beach, cliffs, bay, and reef. Instanced palms, forest trees, grass, shrubs, and rocks; wind moves foliage.
- **Ocean.** Spectral swell and chop, nearshore run-up and foam, depth-based colour, reflections, and clickable ripples. Underwater: reef, seagrass, schools of fish, deep-sea sharks (signature sixgill + rare wreck emerge), caustics, and Beer's-law fog.
- **Sky and weather.** Hour picks snap instantly to dawn through night (no animated full-day chase). Each weather choice snaps matching volumetric cloud types — cumulus, stratocumulus deck, convective towers, cirrus — plus lighting. **Places** (`1`–`8` or the Places strip) moves the camera. Key `8` is the wreck. Weather, clouds, and the hour stay put. Shift+`1`–`6` goes to six places on the island. Hour and Weather still set the light. Fly climbs through a real cloud density, including the sea: fair weather carries more cumulus, a broken higher band, and cirrus near 12 km, with grey cores and a silver rim. Storm decks stay dark. Clouds cast shadows and shafts; rain, mist, and wind drive plants, sea, and sound.
- **Life and sound.** Insects near flowers and canopy; birds, surf, wind, and weather ambience. An original score (*Beneath the Blue*) can be toggled with `N`. Everything is synthesised in the Web Audio API — no recordings.

Capture helpers (`?tod=`, `?wx=`, `?shot=`, `?space=`, and related flags) are documented in [WINDWARD_NOTES.md](WINDWARD_NOTES.md).

## How it is built

`source/` is the readable copy. `node source/build.mjs` writes `index.html` and reports sizes. The shipped page strips comments and spare whitespace but keeps names so runtime errors still map to source. `node source/build.mjs --dev` packs the page without that strip. `node source/pack-gate.mjs` checks that the packer still produces runnable JavaScript and that `index.html` was packed by that same code.

| File | Role |
|---|---|
| `source/gpu.js` | Bind-group, layout, and pass helpers |
| `source/island.js` | Fixed-seed coast and bathymetry |
| `source/sky.js` | Atmosphere, weather map, clouds, panorama bake |
| `source/shaders.js` | Terrain, plants, air, and water WGSL |
| `source/ocean.js` | Spectral sea (FFT tiles) and shared wave lookup |
| `source/shore.js` | Nearshore run-up, foam, wet sand |
| `source/fish.js` | Reef, coral, seagrass, fish |
| `source/env.js` | Shared hour, sun/moon, weather, wind |
| `source/insects.js` | Insects and flowering shrubs |
| `source/birds.js` | Flocks, wing shader, shore and forest birds |
| `source/app.js` | WebGPU app, camera, vegetation, audio |
| `source/bench.js` | Repeatable fly-through benchmark (deferred, not in the critical gzip) |
| `source/pack.mjs` | Comment-and-whitespace packer used by the build |
| `source/ui.css` | Overlay UI |
| `source/build.mjs` | Packs the files above into `index.html` |

Nothing is allocated per frame on purpose: uniforms, instance lists, and scratch matrices are reused. Plants and rocks are prototype meshes drawn as instances. Sunlight uses depth maps so trunks shade sand and water.


## Size

Kilobytes below are 1024 bytes. The gate compares raw bytes, so a line that prints `200.0 KB` can still be a different byte count than the ceiling.

| | |
|---|---|
| Source (with comments) | ~937 KB |
| of which shaders (WGSL) | ~295 KB |
| `index.html` | ~719 KB |
| gzipped | ~255 KB |
| brotli | ~214 KB |
| critical gzip (css+js) | ~226 KB |

The hard ceiling is 1024 KiB for page gzip, page brotli, and critical gzip. Critical gzip at 250 KiB is a target that still passes. `node source/budget-gate.mjs` enforces that. Deep-sea/sharks load deferred inside the same HTML file. The page fetches nothing after load: no images, models, audio, fonts, or external scripts. README images under `media/` are for GitHub only.

## Performance

Resolution follows frame rate: under ~40 fps the page draws fewer pixels (down to half the preset), and restores them when there is headroom. If the menu stays under ~22 fps on an auto-chosen preset, it reloads one level down. `?dyn=0` disables this; captures and the `B` benchmark never use it.

Plant density, cloud quality, shadows, reflections, and water detail stay at the chosen preset. Use `H` and `B` to compare builds by GPU milliseconds, not FPS alone.

## Known limits

- Requires WebGPU. Without it, the page shows a message instead of the island.
- High detail is aimed at a desktop GPU; use Medium or Low if the frame rate is poor.
- Thin palm leaflets can shimmer; optional `?msaa=4` helps where it works, but is known to break on at least one Mac.
- Phones run at Low detail; expect a modest frame rate on weaker devices.

## How it was made

A free-time open-source experiment. The founder works in multimedia, video, and animation — not as an experienced software engineer — and directed the build in [Cursor](https://cursor.com), primarily with Fable 5.2 and other models (Grok and Auto used sparingly). About a week of that work was enough to put something on GitHub. [WINDWARD_NOTES.md](WINDWARD_NOTES.md) holds compact notes on layout, systems, and trade-offs.

Main inspiration: [Abyssal Garden](https://github.com/Noniv/abyssal-garden) by Maksymilian Dendura.

## Security

Windward does not implement cryptography. The public site is one HTML file served by GitHub Pages. Transport security is the host's HTTPS. Checking that a copy of the file is the one this repository built is a separate question, and this repository does not yet sign releases.

Inventory, supply chain, signing options, and post-quantum posture:

- [WINDWARD_SECURITY.md](WINDWARD_SECURITY.md)
- [WINDWARD_CRYPTO_INVENTORY.md](WINDWARD_CRYPTO_INVENTORY.md)
- [WINDWARD_SUPPLY_CHAIN.md](WINDWARD_SUPPLY_CHAIN.md)
- [WINDWARD_SECURITY_ROADMAP.md](WINDWARD_SECURITY_ROADMAP.md)

`node source/security-gate.mjs` checks the shipped page for unexpected network references, Web Crypto and other cryptographic APIs, secret-shaped strings, and third-party npm dependencies. It writes a SHA-256 manifest and a small SBOM under `dist/`. Those files are integrity notes, not signatures. The size gate runs the same check after it measures the page.

## License

[MIT](LICENSE). The idea of a single-file procedural WebGPU world, and the shape of the controls, comes from Abyssal Garden (also MIT). The coast, shaders, and page are written for this project.
