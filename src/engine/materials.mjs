/**
 * Starting parameters for 1–6 kW Fiber Laser tube cutting.
 *
 * Based on published IPG / Raycus fiber laser cutting tables for mild steel (O2),
 * stainless steel 304 (N2), and aluminium 6061 (N2) across 1, 2, 3, and 6 kW
 * sources (wall thicknesses 1–6 mm). Always confirm against your machine's cut
 * chart and test on scrap before production cutting.
 */

export const ASSIST_GASES = ['N2', 'O2', 'Air'];
export const LASER_POWERS_KW = [1, 2, 3, 6];
export const DEFAULT_LASER_POWER_KW = 2;

// Row tuple: [wallMm, cutSpeedMmMin, kerfMm, pierceDelaySec, assistGas, laserPowerPct, gasPressureBar, focusMm]
const TABLES = {
  mild: {
    1: [[1, 9000, 0.12, 0.1, 'O2', 100, 2, 2], [1.5, 6747, 0.13, 0.15, 'O2', 100, 2, 2], [2, 5500, 0.14, 0.2, 'O2', 100, 2, 2], [3, 3000, 0.15, 0.4, 'O2', 100, 0.5, 2], [4, 2700, 0.18, 0.6, 'O2', 100, 0.5, 2], [5, 2100, 0.2, 0.9, 'O2', 100, 0.5, 2], [6, 1500, 0.22, 1.2, 'O2', 100, 0.4, 2]],
    2: [[1, 9000, 0.12, 0.1, 'O2', 60, 3, 3], [1.5, 6890, 0.13, 0.15, 'O2', 60, 3, 3], [2, 5700, 0.14, 0.2, 'O2', 60, 3, 3], [3, 3200, 0.15, 0.4, 'O2', 100, 0.6, 4], [4, 3000, 0.18, 0.6, 'O2', 100, 0.6, 4], [5, 2600, 0.2, 0.9, 'O2', 100, 0.6, 4], [6, 2500, 0.22, 1.2, 'O2', 100, 0.6, 4]],
    3: [[1, 9000, 0.12, 0.1, 'O2', 40, 3, 2.5], [1.5, 7100, 0.13, 0.15, 'O2', 40, 2.75, 2.5], [2, 6000, 0.14, 0.2, 'O2', 40, 2.5, 2.5], [3, 3600, 0.15, 0.4, 'O2', 100, 0.6, 3.5], [4, 3400, 0.18, 0.6, 'O2', 100, 0.6, 3.5], [5, 3200, 0.2, 0.9, 'O2', 100, 0.6, 3.5], [6, 2800, 0.22, 1.2, 'O2', 100, 0.6, 3.5]],
    6: [[1, 10000, 0.12, 0.1, 'O2', 20, 3, 2], [1.5, 7417, 0.13, 0.15, 'O2', 20, 2.25, 2], [2, 6000, 0.14, 0.2, 'O2', 20, 1.5, 2], [3, 3800, 0.15, 0.4, 'O2', 33, 0.5, 3], [4, 3400, 0.18, 0.6, 'O2', 42, 0.5, 3], [5, 3200, 0.2, 0.9, 'O2', 50, 0.5, 3], [6, 2800, 0.22, 1.2, 'O2', 67, 0.6, 3]],
  },
  stainless: {
    1: [[1, 25000, 0.14, 0.1, 'N2', 100, 12, -0.5], [1.5, 13753, 0.15, 0.15, 'N2', 100, 13, -0.75], [2, 9000, 0.16, 0.2, 'N2', 100, 14, -1], [3, 3000, 0.18, 0.4, 'N2', 100, 14, -1.5], [4, 1500, 0.2, 0.6, 'N2', 100, 14, -2.5]],
    2: [[1, 35000, 0.14, 0.1, 'N2', 100, 10, 0.5], [1.5, 16819, 0.15, 0.15, 'N2', 100, 11, 0.25], [2, 10000, 0.16, 0.2, 'N2', 100, 12, 0], [3, 6000, 0.18, 0.4, 'N2', 100, 12, -1], [4, 3200, 0.2, 0.6, 'N2', 100, 14, -1.5], [5, 1800, 0.23, 0.9, 'N2', 100, 15, -2.5], [6, 1000, 0.26, 1.2, 'N2', 100, 16, -3.5]],
    3: [[1, 55000, 0.14, 0.1, 'N2', 100, 10, 0], [1.5, 30435, 0.15, 0.15, 'N2', 100, 11, -0.25], [2, 20000, 0.16, 0.2, 'N2', 100, 12, -0.5], [3, 8000, 0.18, 0.4, 'N2', 100, 12, -1.5], [4, 4500, 0.2, 0.6, 'N2', 100, 14, -2], [5, 3000, 0.23, 0.9, 'N2', 100, 14, -2.5], [6, 2000, 0.26, 1.2, 'N2', 100, 16, -3]],
    6: [[1, 70000, 0.14, 0.1, 'N2', 100, 12, 0], [1.5, 47442, 0.15, 0.15, 'N2', 100, 12, -0.5], [2, 36000, 0.16, 0.2, 'N2', 100, 12, -1], [3, 18000, 0.18, 0.4, 'N2', 100, 12, -1], [4, 13000, 0.2, 0.6, 'N2', 100, 12, -1.5], [5, 7800, 0.23, 0.9, 'N2', 100, 14, -3], [6, 6300, 0.26, 1.2, 'N2', 100, 14, -3.5]],
  },
  aluminium: {
    1: [[1, 25000, 0.15, 0.1, 'N2', 100, 10, -0.5], [1.5, 10849, 0.16, 0.15, 'N2', 100, 12, -0.75], [2, 6000, 0.17, 0.2, 'N2', 100, 14, -1]],
    2: [[1, 30000, 0.15, 0.1, 'N2', 100, 10, 1.5], [1.5, 13846, 0.16, 0.15, 'N2', 100, 11, 1.5], [2, 8000, 0.17, 0.2, 'N2', 100, 12, 1.5], [3, 4000, 0.19, 0.4, 'N2', 100, 14, 1], [4, 2500, 0.22, 0.6, 'N2', 100, 15, 0.5], [5, 1900, 0.25, 0.9, 'N2', 100, 15, 0.5], [6, 1000, 0.28, 1.2, 'N2', 100, 16, 0.5]],
    3: [[1, 50000, 0.15, 0.1, 'N2', 100, 10, 0.5], [1.5, 29254, 0.16, 0.15, 'N2', 100, 11, 0], [2, 20000, 0.17, 0.2, 'N2', 100, 12, -0.5], [3, 8000, 0.19, 0.4, 'N2', 100, 12, -1.5], [4, 4000, 0.22, 0.6, 'N2', 100, 14, -1.5], [5, 2800, 0.25, 0.9, 'N2', 100, 14, -2.5], [6, 1700, 0.28, 1.2, 'N2', 100, 14, -3]],
    6: [[1, 80000, 0.15, 0.1, 'N2', 100, 10, 0], [1.5, 45073, 0.16, 0.15, 'N2', 100, 11, -0.25], [2, 30000, 0.17, 0.2, 'N2', 100, 12, -0.5], [3, 16000, 0.19, 0.4, 'N2', 100, 12, -1], [4, 10000, 0.22, 0.6, 'N2', 100, 12, -1.5], [5, 8000, 0.25, 0.9, 'N2', 100, 14, -3], [6, 5500, 0.28, 1.2, 'N2', 100, 14, -3]],
  },
};

export const MATERIALS = {
  mild: {
    name: 'Mild steel', density: 7.85,
    feed: TABLES.mild[2].map(([w, f]) => [w, f]),
    kerf: 0.15, assistGas: 'O2', laserPower: 100,
  },
  stainless: {
    name: 'Stainless', density: 7.95,
    feed: TABLES.stainless[2].map(([w, f]) => [w, f]),
    kerf: 0.18, assistGas: 'N2', laserPower: 100,
  },
  aluminium: {
    name: 'Aluminium', density: 2.7,
    feed: TABLES.aluminium[2].map(([w, f]) => [w, f]),
    kerf: 0.19, assistGas: 'N2', laserPower: 100,
  },
};

function resolvePowerKw(powerKw) {
  const kw = Number(powerKw);
  return LASER_POWERS_KW.includes(kw) ? kw : DEFAULT_LASER_POWER_KW;
}

function interpolateCol(rows, wall, col) {
  if (wall <= rows[0][0]) return rows[0][col];
  for (let i = 1; i < rows.length; i++) {
    const [w0, v0] = [rows[i - 1][0], rows[i - 1][col]];
    const [w1, v1] = [rows[i][0], rows[i][col]];
    if (wall <= w1) return v0 + ((v1 - v0) * (wall - w0)) / (w1 - w0);
  }
  const last = rows[rows.length - 1];
  return col === 1 ? Math.max(150, last[col] * (last[0] / wall)) : last[col];
}

export function startingProcess(tube, powerKw = DEFAULT_LASER_POWER_KW) {
  const key = TABLES[tube.material] ? tube.material : 'mild';
  const kw = resolvePowerKw(powerKw);
  const rows = TABLES[key][kw];
  const wall = Number.isFinite(tube.wall) && tube.wall > 0 ? tube.wall : 2;
  return {
    feed: Math.round(interpolateCol(rows, wall, 1)),
    kerf: Math.round(interpolateCol(rows, wall, 2) * 100) / 100,
    pierceDelay: Math.round(interpolateCol(rows, wall, 3) * 100) / 100,
    assistGas: rows[0][4],
    laserPower: Math.round(interpolateCol(rows, wall, 5)),
    gasPressureBar: Math.round(interpolateCol(rows, wall, 6) * 100) / 100,
    focusMm: Math.round(interpolateCol(rows, wall, 7) * 100) / 100,
    laserPowerKw: kw,
  };
}

/** Job overrides on top of verified Fiber Laser starting values. */
export function resolveProcess(job, machine = null) {
  const kw = resolvePowerKw(machine?.laserPowerKw ?? job?.process?.laserPowerKw ?? DEFAULT_LASER_POWER_KW);
  return { ...startingProcess(job.tube, kw), ...(job.process ?? {}) };
}

/** Checks whether tube wall thickness falls inside the material cut table range. */
export function wallInMaterialRange(tube, powerKw = DEFAULT_LASER_POWER_KW) {
  const mat = MATERIALS[tube.material];
  if (!mat) return { inRange: false, min: 0, max: 0, materialName: String(tube.material) };
  const kw = resolvePowerKw(powerKw);
  const rows = TABLES[tube.material][kw];
  const min = rows[0][0];
  const max = rows[rows.length - 1][0];
  return { inRange: tube.wall >= min && tube.wall <= max, min, max, materialName: `${mat.name} (${kw} kW)` };
}
