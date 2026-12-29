<p align="center">
  <img src="docs/assets/banner.svg" alt="TubeCAM — 5-Axis Fiber-Laser Tube &amp; Pipe CAM" width="100%" />
</p>

<p align="center">
  <img src="docs/assets/app-icon.svg" alt="TubeCAM Adaptive App Icon" width="76" height="76" />
</p>

<p align="center">
  <strong>Language:</strong> <strong>English</strong> | <a href="docs/ar/README.md">العربية</a>
</p>

<p align="center">
  <a href="https://github.com/Yousif5991-max/TubeCAM/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Yousif5991-max/TubeCAM/ci.yml?branch=main&amp;style=flat-square&amp;logo=githubactions&amp;logoColor=white&amp;label=CI%20%26%20APK" alt="CI &amp; APK Build" /></a>
  <a href="https://github.com/Yousif5991-max/TubeCAM/releases/latest"><img src="https://img.shields.io/github/v/release/Yousif5991-max/TubeCAM?style=flat-square&amp;color=e03110&amp;label=Release" alt="Latest Release" /></a>
  <a href="tests/"><img src="https://img.shields.io/badge/Tests-105%20%2F%20105%20Passing-10b981?style=flat-square" alt="105/105 Tests Passing" /></a>
  <a href="https://github.com/Yousif5991-max/TubeCAM/releases/latest"><img src="https://img.shields.io/badge/Android_APK-3.80_MiB-e03110?style=flat-square&amp;logo=android&amp;logoColor=white" alt="Android APK 3.80 MiB" /></a>
  <a href="https://github.com/Yousif5991-max/TubeCAM/releases/latest"><img src="https://img.shields.io/badge/Offline_PC-3.40_MiB-2563eb?style=flat-square&amp;logo=windows&amp;logoColor=white" alt="Offline PC 3.40 MiB" /></a>
  <a href="https://github.com/Yousif5991-max/TubeCAM/stargazers"><img src="https://img.shields.io/github/stars/Yousif5991-max/TubeCAM?style=flat-square&amp;color=f59e0b" alt="GitHub Stars" /></a>
  <a href="https://github.com/Yousif5991-max/TubeCAM/network/members"><img src="https://img.shields.io/github/forks/Yousif5991-max/TubeCAM?style=flat-square" alt="GitHub Forks" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-0f172a?style=flat-square" alt="MIT License" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/JavaScript-ES2023-F7DF1E?style=flat-square&amp;logo=javascript&amp;logoColor=0b1929" alt="JavaScript ES2023" />
  <img src="https://img.shields.io/badge/Three.js-r188-0B1929?style=flat-square&amp;logo=threedotjs&amp;logoColor=white" alt="Three.js r188" />
  <img src="https://img.shields.io/badge/OpenCascade-WASM_STEP%2FIGES-0284c7?style=flat-square&amp;logo=webassembly&amp;logoColor=white" alt="OpenCascade WASM" />
  <img src="https://img.shields.io/badge/Android-API_29--35-3DDC84?style=flat-square&amp;logo=android&amp;logoColor=0b1929" alt="Android API 29-35" />
  <img src="https://img.shields.io/badge/Java-17_Keystore-ED8B00?style=flat-square&amp;logo=openjdk&amp;logoColor=white" alt="Java 17" />
  <img src="https://img.shields.io/badge/esbuild-Single_HTML-FFCF00?style=flat-square&amp;logo=esbuild&amp;logoColor=0b1929" alt="esbuild" />
  <img src="https://img.shields.io/badge/Starfire-.cnc_(M07%2FM08)-b91c1c?style=flat-square" alt="Starfire .cnc" />
  <img src="https://img.shields.io/badge/FSCUT_%2F_CypCut-.nc_%2B_JSON-1d4ed8?style=flat-square" alt="FSCUT .nc" />
</p>

> [!IMPORTANT]
> **Standalone Home & Safety-Critical Notice**
>
> - **Official Repository:** TubeCAM now lives in its own isolated home at [`Yousif5991-max/TubeCAM`](https://github.com/Yousif5991-max/TubeCAM) — zero monorepo overhead, dedicated Android/Windows/Linux CI, and verified GitHub Releases.
> - **100% Offline CAD/CAM:** Ships the real C++ **OpenCascade (`occt-import-js`)** `STEP`/`IGES`/`BREP` geometry kernel inside a **3.80 MiB** Android APK and a **3.40 MiB** Windows/Linux/macOS desktop bundle.
> - **No Subscriptions or Cloud Lock-In:** Runs completely offline on shop-floor phones, tablets, and air-gapped PCs without internet access.
> - **Mandatory Hardware Dry Run:** Every exported `.cnc` or `.nc` program **must** undergo a supervised **single-block laser-OFF dry run at 25% feed** on the machine before live cutting ([`docs/STARFIRE_SHOP_FLOOR_CHECKLIST.md`](docs/STARFIRE_SHOP_FLOOR_CHECKLIST.md)).

<table align="center">
  <tr>
    <td width="33%" align="center">
      <a href="https://github.com/Yousif5991-max/TubeCAM/releases/latest">
        <img src="docs/assets/mark-apk.svg" alt="Android APK" width="28" height="28" /><br />
        <strong>Android APK (3.80 MiB)</strong><br />
        <sub>Offline STEP/IGES + 5-axis sim + Downloads export</sub>
      </a>
    </td>
    <td width="33%" align="center">
      <a href="https://github.com/Yousif5991-max/TubeCAM/releases/latest">
        <img src="docs/assets/mark-pc.svg" alt="Offline PC Bundle" width="28" height="28" /><br />
        <strong>Offline PC Zip (3.40 MiB)</strong><br />
        <sub>1-click Windows .bat &amp; Linux/macOS .sh workstation</sub>
      </a>
    </td>
    <td width="33%" align="center">
      <a href="samples/">
        <img src="docs/assets/mark-samples.svg" alt="Samples &amp; Datasheet" width="28" height="28" /><br />
        <strong>Verified Samples &amp; Datasheet</strong><br />
        <sub>3 checksummed .cnc/.nc jobs + 3-jaw chuck .stl</sub>
      </a>
    </td>
  </tr>
</table>

<p align="center">
  <a href="#quick-start-pick-one-path"><strong>Jump to Quick Start ↓</strong></a> ·
  <a href="#workstation--mobile-interface"><strong>5-Tab UI Tour ↓</strong></a> ·
  <a href="#verified-sample-pack"><strong>Sample G-Code ↓</strong></a> ·
  <a href="#honest-scope--shop-floor-safety-protocol"><strong>Safety Checklist ↓</strong></a>
</p>

---

# TubeCAM

**TubeCAM is an offline, deterministic 5-axis fiber-laser tube & pipe CAD/CAM application for Android and PC — built to turn parametric profiles or SolidWorks `STEP`/`IGES` exports into safety-audited **Starfire (`.cnc`)** and **FSCUT / CypCut (`.nc`)** programs in seconds.**

- **Built for real tube-laser job shops:** Covers round, square, rectangular, and flat-sided oval structural tubes up to **6,000 mm** stock bars.
- **Real B-Rep CAD kernel inside 4 MB:** Embeds **OpenCascade Technology (OCCT)** compiled to WebAssembly so `STEP AP214/AP242`, `IGES`, and `BREP` solids tessellate locally in ~`400 ms` with zero cloud uploads.
- **Dual CNC dialects out of the box:** Emits native **Starfire** (`SF-2100C/S`, `SF-2200S`, `SF-2300S`) `.cnc` files and **FSCUT / CypCut (TubePro)** `.nc` programs paired with an open `tubecam.fscut.job/v1` JSON manifest.
- **Hard 11-rule safety gate before export:** `emitSafeGcode()` runs pre-emit geometry checks plus a post-emit G-code dry-run interpreter — blocking unpaired `M07`/`M08` or `M03`/`M05` states, missing `G04` pierce dwells, laser-ON `G00` rapids, and chuck collisions before a single byte is written.
- **Closed-loop 3D digital twin:** Plays back the **emitted G-code text itself** (not an idealized curve) against user-loaded `.stl` machine meshes (`frontChuck`, `rearChuck`, `head`, `steadyRest`, `enclosure`).
- **Shop-floor quoting & traceability:** Computes 1D First-Fit-Decreasing (`6 m` bar) nesting, scrap %, **EGP** job quotes, RFC-4180 Excel `.csv` cut lists, and bilingual **English / Arabic** `-setup.txt` sheets sealed with a `CRC32-FNV` checksum.

```text
STEP / IGES / Parametric Tube -> 5-Axis Toolpath & Kerf -> 11-Rule Safety Gate -> Closed-Loop 3D + STL Twin Sim -> Starfire .cnc / FSCUT .nc -> Laser-OFF Dry Run (25%)
```

> **Desktop-grade 5-axis tube intersection math. Zero subscriptions. Zero cloud lock-in. Fits in 3.80 MiB.**

| Included | Count | What it gives you |
| :--- | :---: | :--- |
| **CNC Post-Processors** | **2** | **Starfire** (`.cnc`, `M07`/`M08`, `G93`/`G94`) and **FSCUT / CypCut** (`.nc`, `M03`/`M05` + `tubecam.fscut.job/v1` JSON manifest) |
| **Tube & CAD Inputs** | **4 + B-Rep** | Parametric Round, Square, Rectangular, and Oval profiles + offline OpenCascade WASM (`STEP`, `IGES`, `BREP`) |
| **Cut Feature Types** | **5** | End miters (`±45°`), coped branch saddles, circular holes, oblong slots, and multi-angle weld-prep bevels (`B ±45°`) |
| **Fiber-Laser Tables** | **1–6 kW** | IPG & Raycus reference speed, power %, kerf, pierce delay, and `O2` / `N2` / `Air` pressure curves across 4 alloy families |
| **Egypt 6 m Shop Presets** | **4** | `EG Light 2 kW`, `EG Job Shop 3 kW`, `EG Heavy 6 kW`, and `FSCUT TubePro` defaults with `6,000 mm` stock & **EGP** costing |
| **Pre-Export Safety Rules** | **11** | Mandatory pre-emit envelope checks + line-by-line post-emit G-code dry-run verification (`GcodeSafetyError` blocks export) |
| **Digital-Twin STL Slots** | **5** | Offline binary/ASCII `.stl` loader (`≤25 MB`/slot) for chucks, jaws, cutting head, steady rest, and safety enclosure |
| **Automated Tests** | **105 / 105** | Deterministic Node.js suite covering 3D intersections, OCCT WASM STEP parsing, `G04` dwell gates, cross-gas guards, and STL AABBs |

---

## Why TubeCAM Exists

Most small and medium structural fabrication workshops run into the same bottleneck between CAD design and the tube laser:

- **Desktop CAM seats cost thousands per year:** Commercial tube-nesting suites lock basic miter, hole, slot, and saddle post-processing behind expensive dongles and annual maintenance contracts.
- **Shop-floor operators often lack a CAD workstation beside the machine:** Urgent length tweaks, bolt-hole offsets, or bevel adjustments force trips back to an engineering office PC.
- **Generic 3-axis sheet-metal CAM breaks on rotary tubes:** Without proper `A`/`C` rotary unwrap, wall-thickness breakthrough compensation, and `G93` inverse-time feed coordination, thick-wall corners burn and chucks get hit.
- **Untested post-processor edits risk expensive crashes:** Hand-editing `M07`/`M08` or forgetting a `G04` pierce dwell on thick mild steel causes blowback onto the protective lens or head collisions near the front chuck.

**How TubeCAM solves that slice cleanly:**

- **Narrow, high-discipline scope:** Focuses 100% on **5-axis fiber-laser tube & pipe cutting** (`X`, `Y`, `Z`, rotary `A`/`C`, tilt `B ±45°`) rather than trying to be a bloated generalist CAD/PLM suite.
- **Runs identically on Android & air-gapped PCs:** Same verified engine powers the **3.80 MiB Android APK** in the operator's pocket and the **3.40 MiB offline PC workstation** in the office.
- **Refuses to export unsafe G-code:** Every copy, save, and batch CLI export passes through the exact same deterministic 11-rule safety gate.

---

## Workstation & Mobile Interface

<p align="center">
  <img src="docs/assets/ui-showcase.svg" alt="TubeCAM 3-Phone Industrial Android &amp; PC UI Showcase" width="100%" />
</p>

Styled after **SigmaTUBE SW × SolidWorks** industrial workstations for glare-free legibility under bright workshop lighting:

- **Industrial Design Language:**
  - **Cool steel-slate workspace (`#F1F4F8`) & pure white cards (`#FFFFFF`):** High-contrast surfaces readable under overhead bay lamps without washed-out dark-on-dark grey text.
  - **SigmaTUBE vermilion accents (`#E03110`):** 3 px top status bar, SolidWorks-style red `+` section badges, and active tab indicators highlight live controls immediately.
  - **Midnight-navy CNC readouts (`#0B1929`):** Monospaced `JetBrains Mono` (`tabular-nums`) Digital Readout (DRO) and G-code inspection console prevent digit jitter during 60 FPS playback.
  - **New Adaptive Launcher Icon:** Isometric 3D beveled structural steel tube with glowing vermilion 45° laser-cut kerf, copper 5-axis nozzle, laser beam, and Android 13+ monochrome themed-icon stencil.
- **5-Tab Operator Workflow:**
  - **`1. Tube` — Stock, Material & CAD Import:** Pick Round / Square / Rectangular / Oval dimensions (`OD`, `W×H`, wall `t`, bar length up to `12,000 mm`), select alloy & `1–6 kW` laser source, apply **Egypt 6 m** presets, or drop in a `.step` / `.iges` / `.brep` solid offline.
  - **`2. Cuts` — Parametric Feature Tree:** Add, duplicate, toggle, or reorder **End Miters**, **Branch Saddles**, **Holes**, **Oblong Slots**, and **Weld-Prep Bevels** (`±45°`) with automatic lead-in/lead-out and kerf offset.
  - **`3. Ask` — Optional Natural-Language Copilot:** Describe cuts in plain English or Arabic when online (API key encrypted inside Android hardware `Keystore` via `AES/GCM/NoPadding`; core CAD/CAM never depends on it).
  - **`4. Simulate` — Closed-Loop 5-Axis Digital Twin:** Scrub through the **actual emitted `.cnc` / `.nc` lines** in 3D with live `X / Y / Z / A / B` DRO coordinates, chuck keep-out cylinder visualization, custom `.stl` jaw/head collision margins, and cycle-time breakdown.
  - **`5. G-code` — Audited Export, Nesting & Setup Sheet:** Inspect numbered G-code, switch between **Starfire `.cnc`** and **FSCUT `.nc`**, review `6 m` bar nesting & **EGP** job cost, and export `.cnc`/`.nc` + `-setup.txt` (`CRC32-FNV`) + `.csv` cut list + `-fscut.json` manifest.

---

## Core Engineering Capabilities

### 1. Parametric Tube Modeler & Offline OpenCascade B-Rep Kernel

- **Instant parametric profiles (`src/engine/profile.mjs`):**
  - Circular pipes (`OD × wall`), square hollow sections (`SHS`), rectangular hollow sections (`RHS` with outer corner radius `R ≈ 2t`), and flat-sided oval tubes.
  - Automatic inner-wall breakthrough offset so angled miters and bevels clear the inner bore cleanly without undercutting the mating weld edge.
- **Offline C++ OpenCascade WASM importer (`src/engine/occt-kernel.mjs`):**
  - Bundles `occt-import-js@0.0.23` (`7.57 MB` uncompressed / `3.26 MiB` inside APK deflate) locally — **zero internet requests**.
  - Parses `STEP AP203/AP214/AP242` (`.step`, `.stp`), `IGES` (`.igs`, `.iges`), and OpenCascade `BREP` (`.brep`) files exported from SolidWorks, Inventor, Fusion, FreeCAD, Rhino, or Onshape.
  - Extracts exact B-Rep triangulation, bounding dimensions, centerline axis alignment, and detected cut loops in ~`407 ms` on mid-range ARM64 Android hardware.
- **Pluggable CAD kernel registry (`src/engine/kernel-contract.mjs`):**
  - Clean capability contract separating the active `occt-wasm` runtime from future native desktop (`occt-native`) or licensed commercial translator plugins.

### 2. True 5-Axis Tube Toolpathing & Bevel Kinematics

- **Analytical 3D surface intersections (`src/engine/toolpath.mjs`):**
  - **Planar end miters:** Computes exact rotary unwrap curves around circular and rounded-corner rectangular profiles up to `±60°` miter angles (`±45°` bevel tilt).
  - **Tube-to-tube branch saddles (coped joints):** Solves cylinder-on-cylinder and profile-on-profile penetration loci with wall-thickness inner/outer envelope selection for tight fit-up before welding.
  - **Radial & offset holes / oblong slots:** Supports multi-sided pass-through holes (`0°` / `180°`), bolt patterns, and keyway slots with interior pierce lead-ins so pierce spatter never mars the finished edge.
- **Kerf & feedrate coordination (`src/engine/gcode.mjs`):**
  - Applies half-kerf normal offset (`w_k / 2`) outward on external trim cuts and inward on internal holes/slots.
  - Supports **Inverse-Time (`G93`)** coordinated rotary+linear feed (`F_G93 = F_linear / Δs_3D`) so surface cutting speed stays constant around tight rectangular tube corners, as well as standard **`G94` (`mm/min`)** mode.
  - Full closed-form equations live in [`docs/MATH_REFERENCE.md`](docs/MATH_REFERENCE.md).

### 3. Dual CNC Post-Processors: Starfire (`.cnc`) & FSCUT / CypCut (`.nc`)

| Capability | Starfire Post (`starfire`) | FSCUT / CypCut Post (`fscut`) |
| :--- | :--- | :--- |
| **Target Controllers** | Starfire `SF-2100C/S`, `SF-2200S`, `SF-2300S`, `SF-HC` | Friendess **FSCUT-3000S / 4000E / 5000** (`TubePro` / `CypTube`) |
| **Output Extension** | `.cnc` + `-setup.txt` + `.csv` | `.nc` + `-fscut.json` (`tubecam.fscut.job/v1`) + `-setup.txt` + `.csv` |
| **Default Laser ON / OFF** | `M07` (shutter/gas ON) / `M08` (laser OFF) | `M03` (beam ON) / `M05` (beam OFF) |
| **Pierce Dwell Policy** | `G04 P<ms>`, `G04 X<s>`, or controller-`internal` | **Mandatory explicit `G04` dwell** (`internal` blocked by safety gate) |
| **Coordinate & Cancel Header** | `G90 G21 G40 G17` + safe retract `Z` + `M08` | `G90 G21 G40` + safe retract `Z` + `M05` + layer metadata |
| **Rotary & Tilt Axes** | `A` or `C` (`0°–360°` continuous), `B` (`±45°` bevel) | `A` or `C` (`0°–360°` continuous), `B` (`±45°` bevel) |

### 4. Mandatory 11-Rule Pre-Export Safety Gate (`emitSafeGcode`)

Every export route — UI copy button, Android `Downloads` save, PC file download, and headless CLI — calls `emitSafeGcode()` (`src/engine/safety.mjs`):

```mermaid
flowchart LR
  A["1. CAD / Parametric Input"] --> B["2. 5-Axis Toolpath & Kerf"]
  B --> C{"3. Pre-Emit Bounds Gate"}
  C -- "Chuck / Axis / Bevel Fault" --> X["BLOCKED (GcodeSafetyError)"]
  C -- "Pass" --> D["4. Starfire .cnc / FSCUT .nc Post"]
  D --> E{"5. Line-by-Line Dry-Run Interpreter"}
  E -- "Unpaired M-Code / Missing G04 / Laser-ON G00" --> X
  E -- "0 Violations" --> F["6. Checksummed Export + Closed-Loop 3D Sim"]
```

- **Pre-emit physical & controller checks (`validateBeforeEmit`):**
  - Verifies feature `X` coordinates clear the front-chuck jaw keep-out zone (`chuckClearanceMm`, e.g. `45–65 mm`) and stay within usable bar travel.
  - Clamps and rejects bevel tilt angles exceeding the machine's physical `B`-axis limit (`maxBevelDeg`, typically `±45°`).
  - Validates positive cutting feedrates, pierce heights (`Z_pierce > Z_cut`), safe retract clearance (`Z_safe`), and explicit `G04` pierce dwell when targeting `fscut`.
- **Post-emit G-code dry-run interpreter (`dryRunProgram`):**
  - Re-parses the **generated G-code string line by line** to guarantee `G90` absolute positioning and `G40` cutter-comp cancel before any motion.
  - Proves `100%` of `G00` rapid moves execute with the laser strictly **OFF** (`M08` / `M05`).
  - Proves strict `1:1` laser ON/OFF pairing with **zero nested fires** and confirms the program ends with laser **OFF**, safe `Z` retract, and `M30`.
  - Rejects `NaN`, `Infinity`, control characters, or non-ASCII bytes that hang industrial RS-232 / USB CNC parsers.

### 5. Closed-Loop 3D Simulation, STL Digital Twin & Analytical Thermal Hints

- **True closed-loop G-code backplot (`src/engine/playback.mjs`):**
  - Parses the exact `.cnc` / `.nc` lines you are about to put on the USB stick — if a line is not in the file, it does not move in the viewport.
  - Models servo acceleration ramps, rapid vs. cut vectors, pierce events, and rotary `A`/`B` kinematics at 60 FPS.
- **Offline `.stl` machine digital twin (`src/view/twin-loader.mjs`, `src/engine/digital-twin.mjs`):**
  - Load real binary or ASCII `.stl` CAD meshes (`≤25 MB` per slot) directly into 5 machine slots: `frontChuck`, `rearChuck`, `head`, `steadyRest`, and `enclosure`.
  - Automatically computes exact 3D axis-aligned bounding boxes (AABBs), attaches chuck meshes to the rotating `A`-axis spindle, and flags sub-millimeter clearance warnings during playback.
- **Analytical process-physics hints (`src/engine/process-physics.mjs`):**
  - Computes linear heat input (`J/mm`), kerf volume rate, pierce blowout risk, and low-pressure dross warnings (`analytical-v1` engineering heuristics — explicitly labeled, never misrepresented as CFD/FEA).
  - Includes cross-gas safety logic: never compares `N2` high-pressure stainless cutting against an `O2` mild-steel baseline (`drossRisk: 'unknown'` with clear operator guidance).

### 6. 6-Meter Bar Nesting, EGP Workshop Quoting & Checksummed Setup Sheets

<p align="center">
  <img src="docs/assets/nesting-6m.svg" alt="TubeCAM 1D First-Fit-Decreasing 6,000 mm Stock Bar Nesting" width="100%" />
</p>

- **1D First-Fit-Decreasing (`FFD`) stock optimizer (`src/engine/nesting.mjs`):**
  - Packs multi-quantity work orders onto standard **`6,000 mm` (`6 m`)** Egyptian/metric commercial bars while accounting for chuck dead-zone clamping loss (`~120 mm`), trim face allowance, and inter-part saw/laser kerf.
  - Outputs bar count, per-bar part map, usable offcut length, and material utilization %.
- **Instant workshop costing & exports (`src/engine/quality.mjs`):**
  - Calculates laser runtime, pierce count, assist-gas consumption, material weight (`kg`), and total job price in **EGP** (or custom currency).
  - Exports an **RFC-4180 Excel `.csv` cut list** and a **bilingual English / Arabic `-setup.txt` operator sheet** stamped with an 8-hex `CRC32-FNV` program checksum so the floor operator can verify file integrity at the pendant.

---

## Verified Accuracy, Laser Cutting Curves & Footprint

### Empirical Verification & On-Device Benchmarks

Every accuracy and latency figure below was measured directly against generated `.cnc`/`.nc` toolpaths and live ARM64 Android hardware:

- **Radial hole geometric accuracy:** **`0.6 µm` (`0.0006 mm`)** RMS deviation against an analytical 3D cylinder intersection audit.
- **45° planar miter flatness:** **`12.2 µm` (`0.0122 mm`)** max coplanarity residual across 360° rotary unwrap with wall-thickness offset.
- **Android APK cold boot to interactive 3D viewport:** **`644–725 ms`** offline (`https://appassets.androidplatform.net/`).
- **Offline OpenCascade WASM `ReadStepFile` execution:** **`407 ms`** on mobile ARM64 WebView (zero network traffic).
- **Safety validator pass rate across bundled sample pack:** **`0` safety violations, `0` chuck collisions, `105 / 105` automated tests green.**

### Built-In `1–6 kW` IPG / Raycus Mild-Steel `O2` Reference Curves

```mermaid
xychart-beta
  title "Mild Steel Cutting Speed vs Wall Thickness (IPG/Raycus O2 Tables, mm/min)"
  x-axis "Wall Thickness (mm)" ["1 mm", "2 mm", "3 mm", "5 mm", "8 mm", "10 mm"]
  y-axis "Feedrate (mm/min)" 0 --> 12500
  line "1.5 kW" [6500, 3800, 2400, 1200, 500, 0]
  line "3.0 kW" [9500, 6200, 4200, 2300, 1150, 780]
  line "6.0 kW" [12000, 9000, 6800, 4200, 2300, 1650]
```

### Why the Full Offline App Fits in `3.80 MiB`

<p align="center">
  <img src="docs/assets/payload-breakdown.svg" alt="TubeCAM 3.80 MiB APK Payload Breakdown" width="100%" />
</p>

- **`85.8%` (`3.26 MiB` compressed / `7.57 MB` raw) — `occt-import-js.wasm`:** Genuine C++ OpenCascade B-Rep `STEP`/`IGES`/`BREP` geometry kernel compiled to WebAssembly.
- **`12.1%` (`471 KB`) — `dist/index.html`:** Entire TubeCAM 5-axis engine, Preact UI, Three.js `r188` 3D renderer, `STLLoader`, and embedded `B612` + `JetBrains Mono` `.woff2` fonts in one self-contained file.
- **`1.3%` (`51 KB`) — `occt-import-js.js` & licenses:** Emscripten JS loader glue and open-source notices.
- **`0.7%` (`28 KB`) — Native Android Java shell (`classes.dex` + vector icon resources):** `WebViewAssetLoader`, Android `Keystore` `AES-GCM` vault, and `MediaStore` `.cnc`/`.nc` exporter — zero bloated cross-platform frameworks.

---

## Quick Start (Pick One Path)

Choose the single workflow that matches your device — all paths run the exact same `v0.2.0` CAM engine and 11-rule safety gate:

### Path 1 — Android Phone or Tablet (Recommended for Shop Floor)

- **Download:** Grab `tubecam-v0.2.0-*-debug.apk` (`3.80 MiB`) from [**Latest Releases**](https://github.com/Yousif5991-max/TubeCAM/releases/latest) (or the latest green [**GitHub Actions `tubecam-apk` artifact**](https://github.com/Yousif5991-max/TubeCAM/actions/workflows/ci.yml)).
- **Install:** Open the `.apk` on Android 10+ (`API 29–35`), or install over ADB:

```bash
adb install -r tubecam-v0.2.0-debug.apk
```

- **Cut workflow on phone:**
  1. Open **TubeCAM** (works in Airplane Mode — zero internet required).
  2. Pick an **Egypt 6 m** preset (e.g., `EG Job Shop 3 kW`) or tap **Import CAD** to load a `.step` / `.iges` file.
  3. Add or review miters, holes, slots, and saddles in **Cuts**.
  4. Tap **Simulate** to verify 5-axis rotary motion and chuck clearance (`> 0 mm`).
  5. Tap **G-code → Save `.cnc` / `.nc`** — files land directly in Android `Downloads/` with exact `.cnc` / `.nc` extensions ready for USB OTG transfer to the laser pendant.

### Path 2 — Offline Windows, Linux, or macOS PC (`3.40 MiB` Bundle)

- **Download:** Grab `tubecam-pc-offline.zip` from [**Latest Releases**](https://github.com/Yousif5991-max/TubeCAM/releases/latest) and extract it anywhere (including an air-gapped shop PC).
- **Launch with one click:**
  - **Windows:** Double-click `START-WINDOWS.bat` (auto-detects `python`, `py`, or `node` and opens `http://127.0.0.1:8765`).
  - **Linux / macOS:** Run `./START-LINUX-MAC.sh` in terminal.
- **Why a local `127.0.0.1` loopback server is included:** Modern browsers block WebAssembly `fetch('occt-import-js.wasm')` over raw `file://` URLs; the 15-line launcher serves `application/wasm` strictly on `127.0.0.1` with zero external traffic.

### Path 3 — Build & Test from Source (Developers)

```bash
git clone https://github.com/Yousif5991-max/TubeCAM.git
cd TubeCAM

# 1. Clean deterministic install (no lifecycle scripts required)
npm ci --include=optional --ignore-scripts

# 2. Run all 105 automated safety, geometry, OCCT WASM, and STL twin tests
npm test

# 3. Build single-file bundle + copy OpenCascade WASM runtime into dist/
npm run build:occt

# 4. Launch offline workstation locally on http://127.0.0.1:8765
bash scripts/launchers/START-LINUX-MAC.sh
```

- **Compile the Android APK locally (requires JDK 17 + Android SDK 35):**

```bash
cd android
./gradlew assembleDebug lint --console=plain
# Output: android/app/build/outputs/apk/debug/app-debug.apk
```

### Path 4 — Headless CLI Batch `STEP`-to-G-Code Pipeline

Automate `STEP`/`IGES` tube conversion and safety auditing in CI or ERP scripts without opening a GUI:

```bash
node scripts/import-step.mjs path/to/part.step \
  --controller starfire \
  --power 3000 \
  --material mild-steel \
  --out out/part.cnc
```

- Runs offline OpenCascade WASM tessellation, feature extraction, kerf compensation, `validateBeforeEmit()`, and `dryRunProgram()`, exiting non-zero on any safety violation.

---

## Verified Sample Pack

Ready-to-inspect shop-floor outputs live directly in [`samples/`](samples/) (and in `tubecam-samples.zip` on Releases):

| File | Controller / Type | Specs & Geometry | Integrity / Notes |
| :--- | :--- | :--- | :--- |
| [`samples/01-starfire-handrail-bevel.cnc`](samples/01-starfire-handrail-bevel.cnc) | **Starfire `.cnc`** | `Ø60.3 × 3.2 mm` mild steel, `800 mm`, `3 kW O2`, 45° bevel miter + holes + slot | `CRC32-FNV: E8461ABB` · `0` dry-run errors |
| [`samples/01-starfire-handrail-bevel-setup.txt`](samples/01-starfire-handrail-bevel-setup.txt) | **EN/AR Setup Sheet** | Matching operator traveler, datum, gas bar, and 25% dry-run sign-off | Bilingual English + Arabic |
| [`samples/02-fscut-egypt-gate-post.nc`](samples/02-fscut-egypt-gate-post.nc) | **FSCUT / CypCut `.nc`** | `50 × 25 × 2 mm` RHS (`1200 mm`, Egypt preset), `3 kW O2`, explicit `G04` dwell | `CRC32-FNV: 5E2C2A99` · `M03`/`M05` paired |
| [`samples/02-fscut-egypt-gate-post-fscut.json`](samples/02-fscut-egypt-gate-post-fscut.json) | **FSCUT Job Manifest** | Open `tubecam.fscut.job/v1` profile, kerf, pierce, and layer metadata | Machine-readable JSON sidecar |
| [`samples/03-starfire-stainless-rack.cnc`](samples/03-starfire-stainless-rack.cnc) | **Starfire `.cnc`** | `40 × 40 × 1.5 mm` `SS304`, `600 mm`, `2 kW N2` (`11 bar`), 4-hole rail | `CRC32-FNV: 3BBAC1A1` · Nitrogen clean cut |
| [`samples/04-front-chuck-3jaw-160.stl`](samples/04-front-chuck-3jaw-160.stl) | **Digital-Twin `.stl`** | `Ø160 mm` 3-jaw pneumatic tube-laser chuck (`164` triangles, binary STL) | Load in **Settings → Digital Twin → Front Chuck** |

- **Interactive Visual Engineering Datasheet:** Open [`docs/datasheet.html`](docs/datasheet.html) in any browser to explore interactive `1–6 kW` speed charts, controller dialect diffs, and safety-gate diagrams.

---

## Deep-Dive Reference

<details>
<summary><strong>1. Egypt 6 m Workshop Presets &amp; Alloy Coverage (1–6 kW)</strong></summary>

<br />

Designed around standard **6,000 mm (`6 m`)** structural hollow-section stock lengths, common IPG/Raycus sources, and local **EGP** job-shop costing:

- **`EG Light 2 kW` (Handrails, Furniture & Light Displays):**
  - Default tube: `20 × 20 × 1.5 mm` or `Ø38 × 1.5 mm`, `6,000 mm` bar, `2.0 kW` fiber source, `O2` / `N2` tables, compact `45 mm` front-chuck keep-out.
- **`EG Job Shop 3 kW` (Gates, Trusses & General Fabrication — Default):**
  - Default tube: `60 × 30 × 2.0 mm` / `50 × 25 × 2.0 mm` mild steel, `6,000 mm` bar, `3.0 kW` source, `O2` assist gas, `55 mm` chuck clearance, **EGP** per-kg & per-minute quoting.
- **`EG Heavy 6 kW` (Structural Columns, Chassis & Thick Pipe):**
  - Default tube: `100 × 100 × 6.0 mm` or `Ø114 × 6.0 mm`, `6,000 mm` bar, `6.0 kW` high-power pierce dwell + `B ±45°` weld-prep bevel allowance, `65 mm` chuck clearance.
- **Supported Material Families (`src/engine/materials.mjs`):**
  - **Mild / Carbon Steel (`S235` / `S355` / `A36`):** `O2` exothermic cutting (`0.8–3.5 bar`) up to `12 mm` wall.
  - **Stainless Steel (`304` / `316L`):** High-pressure `N2` oxide-free cutting (`12–18 bar`).
  - **Aluminum (`6061` / `6063`):** High-pressure `N2` or shop `Air` with reflection-safe pierce dwell.
  - **Galvanized Structural Steel:** Tuned `N2` / `Air` parameters to minimize zinc-vapor edge burr.

</details>

<details>
<summary><strong>2. All 11 Pre-Export Safety &amp; Dry-Run Rules (src/engine/safety.mjs)</strong></summary>

<br />

`emitSafeGcode()` throws a structured `GcodeSafetyError` (blocking clipboard copy and file download) if **any** of these 11 invariants fail:

1. **Known Controller Dialect:** Target controller must exist in `CONTROLLERS` (`starfire` or `fscut`) with defined `M-ON` / `M-OFF` codes.
2. **Front-Chuck Jaw Keep-Out:** Minimum toolpath `X` (minus kerf & bevel projection) must stay strictly `≥ chuckClearanceMm`.
3. **Machine `X` Travel Envelope:** Maximum toolpath `X` must not exceed usable bar length (`tube.length - tailDeadZone`).
4. **5-Axis `B`-Tilt Mechanical Limit:** Every cut point's bevel angle `|B|` must stay `≤ machine.maxBevelDeg` (`±45°`).
5. **Positive Feed, Power & Safe Heights:** Cutting feedrate `F > 0`, laser power `0 < P ≤ 100%`, and `Z_safe > Z_pierce ≥ Z_cut`.
6. **Explicit FSCUT Pierce Dwell (`invalid-fscut-dwell`):** When `controller === 'fscut'`, pierce dwell mode cannot be `'internal'` — an explicit `G04` dwell block is enforced after every `M03`.
7. **Mandatory Modal Safety Header:** Dry-run confirms `G90` (absolute coordinates), `G21` (metric `mm`), and `G40` (cutter-comp cancel) appear before the first motion block.
8. **Zero Laser-ON `G00` Rapids:** Any `G00` rapid move executed while the simulated shutter state is `ON` triggers an immediate abort.
9. **Strict `1:1` Laser ON/OFF Pairing:** Rejects double-ON (`M07` while already `ON`), orphan-OFF, or any cut ending without `M08`/`M05`.
10. **Safe Program Termination:** Confirms beam is `OFF`, head retracts to `Z ≥ Z_safe`, and program closes cleanly with `M30` / `M02`.
11. **Strict Printable ASCII & Finite Numerics:** Rejects `NaN`, `Infinity`, `undefined`, null bytes, or non-ASCII control codes outside standard `\r\n`.

</details>

<details>
<summary><strong>3. Hardened Android WebView, Keystore &amp; WASM CSP Architecture</strong></summary>

<br />

- **Zero `file://` WebView vulnerabilities (`MainActivity.java`):**
  - Uses `WebViewAssetLoader` over `https://appassets.androidplatform.net/` with canonical path resolution that blocks `..` directory traversal and serves `.wasm` with strict `application/wasm` MIME headers for streaming compilation.
  - Disables `setAllowFileAccess(false)` and `setAllowContentAccess(false)` on the WebView.
- **Scoped Content-Security-Policy (`build.mjs` + `src/index.html`):**
  - Standalone builds forbid `'unsafe-eval'`.
  - `--with-occt` builds scope `'unsafe-eval' 'wasm-unsafe-eval'` and `connect-src 'self'` specifically so Emscripten `embind` can register OpenCascade C++ bindings offline while blocking third-party scripts, frames, and forms.
- **Hardware-backed secret storage (`SecretBox.java`):**
  - If the user configures an optional AI key for the `Ask` tab, it is encrypted with a 256-bit `AES/GCM/NoPadding` key generated inside Android `Keystore` — never stored in `localStorage` or plaintext `SharedPreferences`.
- **Android 10+ `MediaStore` `.cnc` / `.nc` extension preservation (`TubeHost.java`):**
  - Writes `.cnc` and `.nc` exports using `application/octet-stream` so Android's `MediaStore.Downloads` provider never mangles `part.cnc` into `part.cnc.txt`.

</details>

<details>
<summary><strong>4. Troubleshooting &amp; Common Questions</strong></summary>

<br />

- **Opening `dist/index.html` directly via `file://` on PC says "OpenCascade WASM unavailable":**
  - Browsers block `fetch()` for `.wasm` files on `file://` origins. Launch via `START-WINDOWS.bat`, `./START-LINUX-MAC.sh`, or `python3 -m http.server 8765 --bind 127.0.0.1` instead.
- **Can I import native SolidWorks `.sldprt` or `.sldasm` files directly?**
  - No — native `.sldprt` uses proprietary Parasolid binary streams. In SolidWorks, choose **File → Save As → `STEP AP214 (*.step)`** (takes 2 seconds), then load the `.step` file offline in TubeCAM.
- **Android says "App not installed as package conflicts with an existing package" when upgrading debug APKs:**
  - CI debug builds use ephemeral signing keys. Uninstall the previous debug build once (`adb uninstall com.tubecam.app` or long-press → Uninstall on phone), then install the new `.apk`.
- **Why does `process-physics` show `drossRisk: unknown` when I switch assist gas?**
  - By design: if you override assist gas (e.g., running `N2` on a table row calibrated for `O2`), TubeCAM refuses to compare incompatible pressure regimes and prompts you to verify nozzle bar on your laser source chart.

</details>

<details>
<summary><strong>5. Release History (v0.1.0 → v0.2.0)</strong></summary>

<br />

- **`v0.2.0` (Current — Standalone Release):**
  - Isolated TubeCAM into [`Yousif5991-max/TubeCAM`](https://github.com/Yousif5991-max/TubeCAM) with dedicated cross-platform GitHub Actions CI (`ci.yml`) building Android APK + offline PC zip + sample pack.
  - Designed and integrated the new **5-axis fiber-laser adaptive Android launcher icon**, monochrome Android 13+ stencil, web SVG favicon, and `#0B1929` / `#E03110` native window chrome.
  - Bundled verified `.cnc`, `.nc`, `-fscut.json`, `-setup.txt`, and `160 mm` 3-jaw chuck `.stl` samples in [`samples/`](samples/) plus 1-click offline PC launchers in [`scripts/launchers/`](scripts/launchers/).
  - Completed the **SigmaTUBE SW × SolidWorks** industrial UI theme and flagship bilingual EN/AR documentation.
- **`v0.1.0` (Initial Foundation):**
  - Starfire `.cnc` & FSCUT `.nc` post-processors, 11-rule safety validator, closed-loop 3D playback, offline OpenCascade WASM `STEP`/`IGES`/`BREP` importer, Three.js `STLLoader` digital twin, Egypt `6 m` presets, EGP quoting, and `105/105` automated tests.
- Full commit-level details: [`CHANGELOG.md`](CHANGELOG.md).

</details>

---

## Honest Scope & Shop-Floor Safety Protocol

### What TubeCAM Guarantees vs. What It Deliberately Does Not Claim

- **Supported & verified today:**
  - Offline `STEP AP203/214/242`, `IGES`, and `BREP` solid import via C++ OpenCascade WASM (`occt-import-js`), plus parametric Round, Square, Rectangular, and Oval tubes.
  - 5-axis fiber-laser toolpaths (`X`, `Y`, `Z`, `A`/`C` rotary, `B ±45°` tilt) with kerf compensation, `G93`/`G94` feeds, **Starfire `.cnc`**, and **FSCUT `.nc` + open JSON manifest**.
  - Deterministic 11-rule syntax, modal, pairing, dwell, and envelope dry-run auditing + offline `.stl` digital-twin clearance visualization.
- **Explicit non-claims (engineering honesty):**
  - **Not a native `.sldprt` / Parasolid reader:** Export `STEP` from SolidWorks/Inventor first.
  - **Not a proprietary Friendess binary `.zx` / `.lxds` writer:** FSCUT integration uses standard G-code (`.nc`) plus the open `tubecam.fscut.job/v1` JSON sidecar.
  - **Not a multi-physics CFD / FEA melt-pool solver:** Heat-input and dross indicators use fast `analytical-v1` shop-floor equations.
  - **Not a substitute for physical machine interlocks:** Software cannot see warped 6 m stock, loose chuck jaws, dirty protective windows, or misaligned capacitive height sensors (`BCS100`).

> [!WARNING]
> **Mandatory 6-Step Shop-Floor Dry-Run Protocol Before Live Laser Cutting**
>
> High-power (`1–6 kW`) Class-4 fiber lasers can cause severe equipment damage, fire, or injury if machine zero, rotary direction, or capacitive height control is misconfigured. Before cutting any new program on hardware, complete every step in [`docs/STARFIRE_SHOP_FLOOR_CHECKLIST.md`](docs/STARFIRE_SHOP_FLOOR_CHECKLIST.md):
>
> - [ ] **1. Verify Checksum & Dialect:** Confirm the 8-character `CRC32-FNV` hash on `-setup.txt` matches the loaded `.cnc` (Starfire) or `.nc` (FSCUT) file.
> - [ ] **2. Confirm Chuck Clamping & Jaw Clearance:** Measure physical front-chuck jaw stick-out and verify it is **less** than `chuckClearanceMm` in the setup sheet.
> - [ ] **3. Disable Laser Emission (Shutter / Beam OFF):** Lock the fiber source in **Dry-Run / Guide-Laser-Only** mode on the Starfire or CypCut pendant.
> - [ ] **4. Set Feedrate Override to `25%` & Single-Block Mode:** Keep one hand over the physical **E-Stop** mushroom button.
> - [ ] **5. Step Through First Approach, Rotary Unwrap & Retract:** Confirm `+A`/`+C` right-hand rotation sense, `B`-tilt direction, and capacitive follower (`BCS100`) standoff height.
> - [ ] **6. Verify Assist Gas Type & Regulator Pressure:** Confirm `O2` vs. `N2` bottle selection, nozzle bore diameter (`Ø1.2–2.5 mm`), and coaxial centering tape shot before enabling beam power.

---

## Repository Map

```text
TubeCAM/
├── .github/workflows/ci.yml        # Cross-platform Node 22 tests (105), PC zip & Android APK CI
├── android/                        # Zero-dependency Java 17 Android APK shell (API 29–35)
│   └── app/src/main/
│       ├── java/com/tubecam/app/   # MainActivity (AssetLoader), TubeHost (MediaStore), SecretBox (Keystore)
│       └── res/                    # New 5-axis fiber-laser adaptive icon + SolidWorks slate/vermilion theme
├── docs/
│   ├── ARCHITECTURE.md             # State diagrams, module boundaries & CSP/WASM security design
│   ├── MATH_REFERENCE.md           # Closed-form miter, saddle, kerf, G93/G94 & CRC32-FNV equations
│   ├── STARFIRE_SHOP_FLOOR_CHECKLIST.md  # Printable pre-cut physical machine safety SOP
│   ├── datasheet.html              # Standalone interactive HTML engineering datasheet & charts
│   ├── ar/README.md                # Full RTL Arabic documentation mirror
│   └── assets/                     # Vector SVGs: banner, app-icon, 3-phone UI showcase, 6m nesting, payload
├── samples/                        # Verified Starfire .cnc, FSCUT .nc + JSON, EN/AR setup sheets & chuck .stl
├── scripts/
│   ├── import-step.mjs             # Headless CLI STEP/IGES -> audited .cnc/.nc batch converter
│   └── launchers/                  # 1-click offline PC launchers (START-WINDOWS.bat, START-LINUX-MAC.sh)
├── skills/tubecam-cam/SKILL.md     # Reusable AI coding-agent skill & safety rules for contributors
├── src/
│   ├── engine/                     # Profile, toolpath, OCCT WASM, Starfire/FSCUT posts, safety, nesting, physics
│   ├── ui/                         # Preact 5-tab industrial workstation UI & bilingual setup sheets
│   ├── view/                       # Three.js r188 3D viewport, closed-loop backplot & offline STLLoader twin
│   └── styles/                     # SigmaTUBE SW × SolidWorks design tokens, layout & dark DRO console
├── tests/                          # 105 deterministic Node.js tests (geometry, safety, OCCT WASM, STL twin)
└── build.mjs                       # Single-HTML offline esbuild bundler (+ optional --with-occt WASM packager)
```

- **Architecture & Security Design:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- **Engineering Equations & Kinematics:** [`docs/MATH_REFERENCE.md`](docs/MATH_REFERENCE.md)
- **Shop-Floor Pre-Cut Safety Checklist:** [`docs/STARFIRE_SHOP_FLOOR_CHECKLIST.md`](docs/STARFIRE_SHOP_FLOOR_CHECKLIST.md)
- **Interactive Product Datasheet:** [`docs/datasheet.html`](docs/datasheet.html)
- **Arabic Documentation (`العربية`):** [`docs/ar/README.md`](docs/ar/README.md)
- **Contributor & Controller Guide:** [`CONTRIBUTING.md`](CONTRIBUTING.md) · [`CHANGELOG.md`](CHANGELOG.md)

---

## Star History

<p align="center">
  <a href="https://star-history.com/#Yousif5991-max/TubeCAM&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Yousif5991-max/TubeCAM&amp;type=Date&amp;theme=dark" />
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=Yousif5991-max/TubeCAM&amp;type=Date" />
      <img alt="TubeCAM Star History Chart" src="https://api.star-history.com/svg?repos=Yousif5991-max/TubeCAM&amp;type=Date" width="680" />
    </picture>
  </a>
</p>

---

## Contributing & License

- **Contributions welcome:** New CNC controller dialects (e.g., PA8000, Siemens `840D` tube macros, Fanuc rotary posts), real-machine dry-run test reports, `.stl` chuck fixtures, and regional stock presets — see [`CONTRIBUTING.md`](CONTRIBUTING.md).
- **License:** Released under the [**MIT License**](LICENSE). Free for workshops, operators, students, and commercial integrators.

<p align="center">
  <strong>Star this repo if it helps your workshop · Run the 25% laser-OFF dry run · Cut clean steel.</strong>
</p>
