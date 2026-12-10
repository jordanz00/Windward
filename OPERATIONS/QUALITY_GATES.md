# Quality gates

Product load and shader rules in full: [DEVELOPMENT_STANDARDS.md](../DEVELOPMENT_STANDARDS.md). These are the checks that decide whether work can land.

## Chrome load and WebGPU

Shader and pipeline success means `node source/wgsl-gate.mjs` reports **STATIC OK** and **LOAD OK** with `playing: true`. A JavaScript build by itself is not done.

## Size

`criticalGzip` warns above 230 KiB and fails above 250 KiB. Page gzip warns above 340 KiB and fails above 400 KiB. Brotli warns above 298 KiB and fails above 350 KiB. The numbers live in `source/budget-caps.mjs` and are locked again in `source/budget-gate.mjs`. The critical hard line was 200 KiB until 2026-12-03.

## Security

`node source/security-gate.mjs` checks the shipped page and the dependency inventory. `node source/budget-gate.mjs` runs it after the size checks. It does not change `index.html`. Details: [WINDWARD_SECURITY.md](../WINDWARD_SECURITY.md).

## Rebuild

Rebuild the page with `node source/build.mjs`. Never hand-edit `index.html`.

## Visual accept

A visual accept comes only from real-GPU frames on Jordan's MacBook Pro (Apple M1 Pro). SwiftShader stills are not acceptance.
