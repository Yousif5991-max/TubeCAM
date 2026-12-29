# TubeCAM Architecture

This document defines the module boundaries, deterministic safety pipeline, offline WASM runtime, and extension contracts of **TubeCAM**.

## Safety Gate & Post-Processing Flow

```mermaid
stateDiagram-v2
  [*] --> Geometry: Parametric / OCCT STEP
  Geometry --> Toolpath: Miter, Saddle, Hole, Slot, Kerf
  Toolpath --> ValidateBounds: Limits, Chuck Keep-Out, Bevel
  ValidateBounds --> Blocked: Error (no export)
  ValidateBounds --> EmitGcode: Starfire (.cnc) / FSCUT (.nc)
  EmitGcode --> DryRun: Pairing, G90/G40, Rapids, ASCII
  DryRun --> Blocked: Violation (GcodeSafetyError)
  DryRun --> VerifiedExport: Save .cnc/.nc + Setup + JSON
  VerifiedExport --> ShopFloor: Laser-OFF Dry Run (25% feed)
```

## Module Responsibilities

| Layer | Key Files | Role |
| :--- | :--- | :--- |
| **Geometry & Toolpath** | `src/engine/profile.mjs`, `toolpath.mjs`, `program.mjs`, `materials.mjs` | Tube cross-sections, 3D miter/saddle intersections, kerf offsets, `1–6 kW` IPG/Raycus cutting tables |
| **CAD Import & Contracts** | `src/engine/cad-import.mjs`, `occt-kernel.mjs`, `kernel-contract.mjs` | Active `occt-wasm` (`STEP`/`IGES`/`BREP`) reader plus capability registry for future desktop `occt-native` and commercial `parasolid` |
| **Post & Safety** | `src/engine/gcode.mjs`, `safety.mjs`, `checks.mjs`, `fscut-manifest.mjs` | Starfire `.cnc` (`M07`/`M08`) and FSCUT `.nc` (`M03`/`M05`) emitters, strict M-code/dwell/bevel/rapid checks, open `tubecam.fscut.job/v1` manifest |
| **Physics & Nesting** | `src/engine/process-physics.mjs`, `nesting.mjs`, `quality.mjs` | `analytical-v1` heat-input/dross estimator (not CFD/FEA), FFD 1D 6 m bar nesting, EGP quoting, `CRC32-FNV` setup sheet, CSV cut list |
| **Simulation & Twin** | `src/engine/playback.mjs`, `digital-twin.mjs`, `src/view/tube-view.mjs`, `twin-loader.mjs` | Closed-loop G-code playback, servo move timing, Three.js viewport, binary/ASCII `.stl` loader for chuck/jaw/head/steady-rest/enclosure slots |
| **Android Shell** | `android/app/src/main/java/com/tubecam/app/` | `MainActivity.java` serves `assets/` + `occt/` over `https://appassets.androidplatform.net/` (`application/wasm`, traversal guard); `TubeHost.java` handles Keystore secrets and MediaStore exact `.cnc`/`.nc` saves |

## Key Design Constraints

- **Offline-first:** Zero runtime CDN requests. `dist/index.html` embeds fonts, CSS, and JS; `dist/occt/` hosts the 7.6 MB OpenCascade WASM side-by-side (`--with-occt`).
- **CSP Hygiene:** Standalone builds forbid `'unsafe-eval'`. Only `--with-occt` builds enable `'unsafe-eval' 'wasm-unsafe-eval'` because Emscripten `embind` calls `Function()` during C++ symbol registration.
- **Exact File Extensions:** `TubeHost.saveFile()` uses `application/octet-stream` for `.cnc`/`.nc` so Android 10+ `MediaStore.Downloads` never appends `.txt`.
- **Honest Scope:** No native `.sldprt`/`.sldasm` reader, no licensed Parasolid kernel, no CFD/FEA thermal physics, and no proprietary `.zx`/`.lxds` binary writer.
