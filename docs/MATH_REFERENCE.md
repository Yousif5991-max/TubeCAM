# TubeCAM Mathematical Reference

Detailed geometry, kinematics, feedrate, thermal-estimate, and integrity equations implemented in `src/engine/`. Kept out of the main `README.md` so the landing page stays easy to scan.

## 1. Miter Plane & Bevel Tilt (`toolpath.mjs`)

Audited on `Ø60.3 mm` tube at `45°` → measured plane `45.01°`, max residual `0.0122 mm`:

$$X(\theta) = X_0 + R \sin(\theta)\tan(\alpha), \qquad B(\theta) = \pm\alpha \cos(\theta)$$

## 2. Cylinder–Cylinder Saddle Intersection (`toolpath.mjs`)

Mating pipe radius $R_m$, tube radius $R_t$, centerline offset $e$, intersection angle $\phi$:

$$X(\theta) = \frac{\sqrt{R_m^2 - (R_t \sin\theta + e)^2}}{\sin(\phi)}$$

## 3. Feedrate Compensation (`gcode.mjs`)

$d$ is surface arc length along the cut contour; $d_{\text{prog}}$ is the Euclidean word delta across emitted `X/Y/A/B/Z`:

$$F_{G93} = \frac{F_s}{d}\;[\text{min}^{-1}], \qquad F_{G94} = \frac{F_s \cdot \sqrt{\Delta X^2 + \Delta Y^2 + \Delta A_{\text{out}}^2 + \Delta B^2 + \Delta Z^2}}{d}$$

## 4. Software Kerf Offset (`toolpath.mjs`)

Audited `Ø14.0 mm` hole with $k = 0.16\text{ mm}$ (`G40` active) → `R = 6.9206 mm` vs. `6.9200 mm` target (`0.6 µm` error):

$$\mathbf{p}_{\text{off}} = \mathbf{p} \pm \frac{k}{2}\,\hat{\mathbf{n}}$$

## 5. Analytical Heat Input & Wall Energy Density (`process-physics.mjs`)

Energy-density estimate (`analytical-v1`, **not** CFD/FEA) compared against `1–6 kW` table baselines:

$$Q = \frac{1000 \cdot P_{\text{kW}} \cdot \eta}{F / 60}\;[\text{J/mm}], \qquad E_w = \frac{Q}{t}\;[\text{J/mm}^2]$$

## 6. Tilted Nozzle Chuck Keep-Out (`safety.mjs`, `digital-twin.mjs`)

Prevents tilted bevel nozzle radius $r_h$ from entering chuck jaws; forces `G0 Y0 B0` before `X/A` rapids:

$$X - r_h \lvert\sin(B)\rvert \ge X_{\text{chuck}}$$

## 7. Trapezoidal Servo Move Time (`digital-twin.mjs`)

$$t = \begin{cases} \frac{2v}{a} + \frac{d - v^2/a}{v}, & d \ge \frac{v^2}{a} \\ 2\sqrt{\frac{d}{a}}, & d < \frac{v^2}{a} \end{cases}$$

## 8. USB File Integrity Checksum (`quality.mjs`)

`CRC32-FNV-1a` with offset basis `0x811C9DC5`, printed in `-setup.txt`:

$$h_i = \left((h_{i-1} \oplus b_i) \times \text{0x01000193}\right) \bmod 2^{32}$$
