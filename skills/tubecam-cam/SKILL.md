---
name: tubecam-cam
description: Build, test, audit, and package TubeCAM (5-axis Starfire & FSCUT/CypCut fiber-laser tube CAM with offline OpenCascade WASM, STL digital-twin meshes, and Android APK).
---

# TubeCAM CAM Skill

Use this skill when modifying, auditing, testing, or packaging **TubeCAM** (`https://github.com/Yousif5991-max/TubeCAM`).

## Quick Commands

```bash
npm ci --include=optional --ignore-scripts
npm test
node build.mjs --with-occt
node scripts/import-step.mjs path/to/part.step
```

## Non-Negotiable Safety & Architecture Rules

1. **Always gate export through `emitSafeGcode()`** (`src/engine/plan.mjs` → `src/engine/safety.mjs`). Never emit raw G-code without `validateBeforeEmit()` and `dryRunProgram()`.
2. **Dual-controller rules:**
   - `starfire`: `.cnc`, default `M07`/`M08`, supports `G04P`, `G04X`, or `internal`.
   - `fscut`: `.nc` + open JSON manifest (`tubecam.fscut.job/v1`), default `M03`/`M05`, **must** emit explicit `G04` pierce dwell (`internal` is rejected with `invalid-fscut-dwell`).
3. **Physics estimator (`process-physics.mjs`):** Label as `analytical-v1 (not CFD/FEA)`. Never compare one assist gas pressure (e.g. `N2`) against a different table baseline gas (e.g. `O2`); return `'unknown'` when mismatched.
4. **OpenCascade WASM & CSP:** `occt-import-js` (Emscripten `embind`) calls `Function()` at init. Keep `'unsafe-eval' 'wasm-unsafe-eval'` injected **only** on `--with-occt` builds in `build.mjs`, leaving standalone `src/index.html` tight.
5. **Android shell (`android/`):** Serve local assets via `https://appassets.androidplatform.net/` with `application/wasm` MIME and `..` traversal blocking. Use `application/octet-stream` for `.cnc`/`.nc` in `TubeHost.saveFile()` so Android MediaStore does not append `.txt`.
6. **CI hygiene:** Use `npm ci --include=optional --ignore-scripts` in workflows, avoid control-char regexes (`no-control-regex`), avoid raw emojis in UI buttons, and keep blank lines around Markdown headings/tables/lists/code blocks.
7. **Honesty boundary:** Never claim native SolidWorks `.sldprt`/`.sldasm` import, licensed Parasolid, CFD/FEA thermal solvers, proprietary `.zx`/`.lxds` output, or physical laser safety without a supervised single-block **laser-OFF dry run at 25% feed** (`docs/STARFIRE_SHOP_FLOOR_CHECKLIST.md`).

## Verification Checklist

- [ ] `npm test` passes (`105/105` unit, OCCT WASM, FSCUT dwell/gas, and STL twin tests).
- [ ] `node build.mjs` and `node build.mjs --with-occt` both succeed with expected CSP headers.
- [ ] Sample exports pass `dryRunProgram` (`0` errors), `buildPlayback` (`0` collisions), and match `programChecksum` (`CRC32-FNV`).
- [ ] Android APK builds and lints cleanly (`cd android && ./gradlew assembleDebug lint`).
