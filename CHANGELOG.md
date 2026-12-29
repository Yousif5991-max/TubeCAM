# Changelog

All notable changes to **TubeCAM** ([`Yousif5991-max/TubeCAM`](https://github.com/Yousif5991-max/TubeCAM)) are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.2.0] — 2026-12-29

### Added

- **Standalone Repository Isolation:** Migrated TubeCAM out of the `ECC` monorepo into its dedicated standalone home at `https://github.com/Yousif5991-max/TubeCAM` with zero unrelated dependencies and dedicated cross-platform GitHub Actions CI (`.github/workflows/ci.yml`).
- **New 5-Axis Fiber-Laser Adaptive App Icon & Web Favicon:**
  - Added layered Android adaptive launcher vectors (`ic_launcher_background.xml`, `ic_launcher_foreground.xml`, `ic_launcher_monochrome.xml`, `ic_launcher_round.xml`) featuring an isometric 3D beveled structural steel tube, glowing vermilion 45° laser-cut miter kerf, tapered copper 5-axis laser nozzle, incandescent beam, and molten spark spray.
  - Added high-resolution vector `docs/assets/app-icon.svg` and inline data-URI SVG `<link rel="icon">` in `src/index.html`.
  - Updated `android/app/src/main/res/values/themes.xml` (`#0B1929` CNC navy status bar, `#F1F4F8` steel-slate background, `#E03110` vermilion accent, `#FFFFFF` light navigation bar).
- **Bundled Sample Pack & Offline PC Launchers:**
  - Added verified shop-floor samples directly in `samples/` (`01-starfire-handrail-bevel.cnc` `E8461ABB`, `02-fscut-egypt-gate-post.nc` `5E2C2A99` + `-fscut.json`, `03-starfire-stainless-rack.cnc` `3BBAC1A1`, `04-front-chuck-3jaw-160.stl` 164-triangle 3-jaw chuck, and bilingual EN/AR `-setup.txt` sheets).
  - Added zero-dependency 1-click offline PC launchers (`scripts/launchers/START-WINDOWS.bat` and `scripts/launchers/START-LINUX-MAC.sh`).
- **Flagship ECC-Style Documentation & Visual Assets:**
  - Re-architected `README.md` and `docs/ar/README.md` with high-density bulleted reference sections, 3-column quick-action cards (`mark-apk.svg`, `mark-pc.svg`, `mark-samples.svg`), 3-phone `ui-showcase.svg`, expandable `<details>` engineering guides, and live CI/release badges.
  - Added `docs/MATH_REFERENCE.md`, `docs/ARCHITECTURE.md`, `docs/datasheet.html`, and `skills/tubecam-cam/SKILL.md`.
- **SigmaTUBE SW × SolidWorks Industrial UI Theme:** Upgraded `src/styles/{tokens.css,layout.css,panels.css}` with slate-steel surfaces, vermilion-red active indicators, SolidWorks `+` feature badges, and midnight-navy `tabular-nums` DRO readouts.

### Fixed

- Updated fallback controller error message in `src/engine/safety.mjs` to name both `starfire` and `fscut`.

## [0.1.0] — 2026-12-29

### Added

- **Offline STL Digital Twin:** Real Three.js `STLLoader` (`src/view/twin-loader.mjs`) for `frontChuck`, `rearChuck`, `head`, `steadyRest`, and `enclosure` mesh slots with exact AABB margins, rotating chuck attachment, and 25 MB safety cap.
- **Dual CNC Post-Processors & Thermal Hints:** Added **Starfire** (`.cnc`, `M07`/`M08`) and **FSCUT / CypCut** (`.nc`, `M03`/`M05` + open `tubecam.fscut.job/v1` JSON manifest), `analytical-v1` heat-input/dross estimator (`src/engine/process-physics.mjs`), and pluggable CAD kernel registry (`src/engine/kernel-contract.mjs`).
- **Egypt 6 m Presets & Bilingual Setup Sheets:** Added `EG Light 2 kW`, `EG Job Shop 3 kW`, and `EG Heavy 6 kW` presets, `20×20` / `50×25` / `60×30` structural sizes, bilingual EN/AR safety checklist in `-setup.txt`, and RFC-4180 Excel CSV cut-list export.
- **Hardened Android APK & Offline OpenCascade WASM:** Added `MainActivity.java` serving local assets over `https://appassets.androidplatform.net/` (`application/wasm` MIME, traversal guard), `SecretBox.java` Android Keystore AES-GCM vault, `TubeHost.java` MediaStore `.cnc`/`.nc` extension preservation, and `occt-import-js@0.0.23` (`STEP`/`IGES`/`BREP`).
- **5-Axis Starfire Engine & Safety Gate:** Added `1–6 kW` IPG/Raycus cutting tables, deterministic `validateBeforeEmit()` + `dryRunProgram()`, closed-loop playback, 1D FFD 6 m bar nesting, EGP quoting, and `CRC32-FNV` setup sheet checksums (`105/105` automated tests).

### Fixed

- Enforced explicit `G04` pierce dwell when targeting `fscut` (`invalid-fscut-dwell`) and guarded cross-gas `N2` vs. `O2` pressure comparisons (`drossRisk: 'unknown'`).
