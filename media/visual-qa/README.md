# Visual QA evidence (immutable)

Natural Systems Phase 1 capture runs land here.

## Rules

1. **One directory per run** — e.g. `ns-p1-<shortsha>-swiftshader/`, `ns-p1-<shortsha>-mac/`.
2. **Never overwrite** an existing run folder. Corrections = new run (optionally note `supersedes` in that run’s `RUN.json`).
3. Software / SwiftShader stills are **UNVERIFIED** for look. Mac / discrete-GPU eye-check required for PASS.
4. Required files per automated run: `RUN.json` plus per-shot `NS-*.json` (and `NS-*.png` when capture succeeded).

Harness: `node source/visual-qa-capture.mjs --help` is not implemented — see `docs/visual-qa-manifest.md`.

```bash
node source/visual-qa-capture.mjs --suite natural --q low \
  --out media/visual-qa/ns-p1-<shortsha>-swiftshader
```
