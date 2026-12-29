# Starfire 5-Axis Fiber Laser — Shop-Floor Commissioning Checklist (Phase D)

Use this checklist when running TubeCAM `.cnc` output on your physical **Starfire (`SF-2100C` / `SF-2100S` / `SF-2200S` / `SF-2300S`)** 5-axis fiber-laser tube cutter for the first time.

## 1. Verify OEM M-Codes & Hardware Config

| Setting in TubeCAM | Starfire Default | Verify on Physical Machine |
| :--- | :--- | :--- |
| Laser ON / OFF | `M07` / `M08` | Confirm your machine's shutter/emission macro |
| Assist Gas ON / OFF | *(blank / optional)* | e.g., `M10` / `M11` — test solenoid valve with laser OFF |
| Capacitive Height Follower ON / OFF | *(blank / optional)* | e.g., `M62 P0` / `M63 P0` |
| Power word `S0–S1000` | OFF by default | Enable only if controller reads `S` before `M07` |
| Rotary axis | `A` (deg) | Confirm `A` vs `C`, and `Reverse rotary` matches chuck |
| `B`-axis bevel sign | `+B` / `-B` | Jog `B+5°` in MDI — confirm tilt direction matches simulation |
| Feed mode | `G94` | Confirm controller accepts vector `G94` on `X/A/B/Z` moves |
| Pierce dwell | `G04 P` (sec) | Confirm whether controller uses seconds (`P0.4`) or `G04 X0.4` |

## 2. First-Article Dry Run (Laser OFF!)

1. Copy `<part>.cnc` and `<part>-setup.txt` to USB. Confirm the `CRC32-FNV` hash in the setup sheet matches.
2. Clamp a **scrap tube** of exact OD/wall/material. Confirm `chuckKeepOut` covers the jaws + tilted nozzle radius.
3. Zero `G54`: `X0` at left tip, `Y0` on centerline, `A0` top flat, `B0` vertical.
4. Load `.cnc` in Starfire, disable laser emission (red-dot pointer only), set feed override to **25%**.
5. Run **single-block dry run** watching:
   - Initial `M08` → `Z` retract → `G0 Y0 B0`
   - First `G0 X... A...` rapid clears chuck jaws cleanly
   - `B` tilts only at safe pierce height and resets to `B0` before next rapid
   - Final `M30` leaves laser/gas/follower OFF
6. Cut one **scrap piece** with laser ON, measure final length, miter angle, hole diameters, and dross. Update cut chart feed/kerf/focus in TubeCAM accordingly.

## 3. Optional Supabase Cloud Sync Schema (When Connected)

TubeCAM remains **100% offline-first**. When you sign into Supabase, these 4 tables cleanly mirror local storage:

- `machine_profiles (id, owner_id, name, config_json, updated_at)`
- `parts (id, owner_id, name, tube_json, left_json, right_json, openings_json, process_json, updated_at)`
- `cut_tables (id, owner_id, power_kw, material, wall_mm, feed, kerf, pierce_s, gas, bar, focus_mm)`
- `setup_sheets (id, part_id, checksum, quote_total, created_at)`
