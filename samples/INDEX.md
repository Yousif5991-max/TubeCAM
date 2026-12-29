# TubeCAM Verified Shop-Floor Samples Pack

All `.cnc` and `.nc` files passed `emitSafeGcode()` (**0 safety errors**) and closed-loop 5-axis playback (**0 collisions**).
All `.step` files passed live offline **OpenCascade WASM** (`occt-import-js`) import verification.

## New Sample Jobs Added (05–10)

| File | Controller | Profile & Length | Laser & Gas | CRC32-FNV | Lines |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `05-starfire-saddle-coped-90.cnc` | Starfire SF-2200S `.cnc` | round Ø76.1×3 mm, 850 mm | 3 kW O2 | `9B307AFF` | 330 |
| `06-starfire-heavy-rhs-6kw-g93.cnc` | Starfire SF-2300S `.cnc` | rect 100×50×6 mm, 1800 mm | 6 kW O2 | `A542A0F0` | 572 |
| `07-fscut-aluminium-display-frame.nc` | FSCUT `.nc` + JSON | rect 40×20×2 mm, 900 mm | 3 kW N2 | `FB2A1E83` | 359 |
| `08-fscut-compound-miter-brace.nc` | FSCUT `.nc` + JSON | round Ø48.3×2.5 mm, 750 mm | 2 kW O2 | `85290588` | 313 |
| `09-starfire-fence-rail-25x25.cnc` | Starfire SF-2100C `.cnc` | square 25×25×1.5 mm, 1000 mm | 2 kW O2 | `779729ED` | 497 |
| `10-starfire-pipe-manifold-114.cnc` | Starfire SF-2300S `.cnc` | round Ø114.3×4 mm, 1400 mm | 6 kW O2 | `904CE930` | 552 |

## Core Samples Already Installed (01–04)
- `01-starfire-handrail-bevel.cnc` (`E8461ABB`) — Ø60.3×3.2 mm 45° bevel miter
- `02-fscut-egypt-gate-post.nc` (`5E2C2A99`) + `-fscut.json` — 50×25×2 mm Egypt Gate Post
- `03-starfire-stainless-rack.cnc` (`3BBAC1A1`) — 40×40×1.5 mm SS304 2 kW N2
- `04-front-chuck-3jaw-160.stl` — Front 3-jaw chuck digital-twin mesh

## Digital-Twin Machine STL Slots (11–13)
- `11-rear-chuck-3jaw-170.stl` → Settings → Digital Twin → **Rear Chuck**
- `12-laser-head-bevel-5ax.stl` → Settings → Digital Twin → **Laser Head**
- `13-steady-rest-v-roller.stl` → Settings → Digital Twin → **Steady Rest**

## Real STEP AP214 CAD Solids (14–16)
- `14-rhs-60x40x500.step` — 60×40×500 mm RHS envelope (verified in OCCT WASM)
- `15-shs-80x80x1000.step` — 80×80×1000 mm SHS solid envelope (verified in OCCT WASM; parsed 80×80×1000 mm, select Square in Tube tab for SHS profile)
- `16-rhs-100x50x1200.step` — 100×50×1200 mm RHS envelope (verified in OCCT WASM)

## Excel Nesting Export
- `cut-list-all-samples.csv` — 6 m bar nesting cut list (6 profile groups, 11 bars, 64.1% avg utilization)

> Always run a supervised **single-block laser-OFF dry run at 25% feed** on the real machine before live cutting.
