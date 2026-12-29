# Contributing to TubeCAM

Thank you for contributing to **TubeCAM** ([`Yousif5991-max/TubeCAM`](https://github.com/Yousif5991-max/TubeCAM)). Because this application emits G-code for real 5-axis fiber-laser machinery, deterministic safety and honest engineering scope matter more than feature volume.

## Local Development

```bash
git clone https://github.com/Yousif5991-max/TubeCAM.git
cd TubeCAM
npm ci --include=optional --ignore-scripts
npm test
node build.mjs --with-occt
```

- **Tests:** `npm test` must pass 100% (`105/105` unit, OpenCascade WASM, controller dwell/gas, and STL digital-twin tests).
- **Bundles:** Verify both standalone (`node build.mjs`) and OpenCascade WASM (`node build.mjs --with-occt`) builds stay 100% offline and keep CSP strict (`'unsafe-eval' 'wasm-unsafe-eval'` injected **only** when `--with-occt` is enabled for Emscripten `embind`).
- **Android APK:** Run `cd android && ./gradlew assembleDebug lint --console=plain` (JDK 17 + Android SDK 35).
- **Hygiene:** Zero ESLint warnings (`no-control-regex`, `no-unused-vars`), clean Markdown structure, and `--ignore-scripts` in CI installs.

## Non-Negotiable Safety Rules for Code Changes

- **Mandatory safety gate:** Never bypass `emitSafeGcode()` (`validateBeforeEmit()` + `dryRunProgram()`) before copying, saving, or exporting G-code.
- **Controller completeness:** Every controller profile must define paired laser ON/OFF M-codes, allowed rotary axes, explicit pierce dwell validation, and negative tests proving unsafe programs are blocked.
- **Honest scope:** Never claim guaranteed physical laser safety, native SolidWorks `.sldprt`/`.sldasm` import, licensed Parasolid support, CFD/FEA thermal physics, or proprietary binary `.zx`/`.lxds` output.

## Adding a New CNC Controller Profile

1. Add the controller definition to `CONTROLLERS` in `src/engine/defaults.mjs`.
2. Add explicit dwell, M-code pairing, and modal checks in `src/engine/safety.mjs`.
3. Expose the profile in `src/ui/settings.mjs` and `src/ui/gcode-panel.mjs`.
4. Add positive and negative tests in `tests/` covering valid output, missing dwell, unpaired M-codes, and out-of-envelope bounds.
5. Validate real output against a supervised single-block **laser-OFF dry run at 25% feed** following [`docs/STARFIRE_SHOP_FLOOR_CHECKLIST.md`](docs/STARFIRE_SHOP_FLOOR_CHECKLIST.md).
