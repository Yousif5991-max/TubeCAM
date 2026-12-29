/**
 * FSCUT / CypCut / TubesT job-layer manifest exporter.
 *
 * Friendess binary `.zx` / `.lxds` files are proprietary; this exports an open,
 * versioned JSON cut-layer manifest alongside standard ASCII `.nc` G-code so
 * TubesT / CypCut operators can load exact tube, gas, focus, and cut-order data.
 */

import { sizeText } from './gcode.mjs';
import { programChecksum } from './quality.mjs';

export const FSCUT_MANIFEST_SCHEMA = 'tubecam.fscut.job/v1';

/** Builds a TubesT / FSCUT-friendly JSON job manifest as formatted text. */
export function buildFscutManifest(plan, gcodeText = '') {
  const { job, machine, process, stats, cuts } = plan;
  const kw = process.laserPowerKw ?? machine.laserPowerKw ?? 2;
  const made = (cuts ?? []).filter(c => !c.error);
  const manifest = {
    schema: FSCUT_MANIFEST_SCHEMA,
    controller: 'fscut',
    note: 'Open interchange manifest for FSCUT / CypCut / TubesT workflows. Binary .zx/.lxds formats are proprietary; import accompanying .nc or STEP/DXF and verify M-codes with laser OFF.',
    checksumCrc32Fnv: programChecksum(gcodeText),
    part: {
      name: job.name,
      profile: sizeText(job.tube),
      shape: job.tube.shape,
      wallMm: job.tube.wall,
      lengthMm: job.tube.length,
      material: job.tube.material,
      leftEnd: job.left,
      rightEnd: job.right,
    },
    process: {
      laserPowerKw: kw,
      powerPct: process.laserPower ?? 100,
      assistGas: process.assistGas ?? 'O2',
      gasPressureBar: process.gasPressureBar ?? 0.6,
      focusMm: process.focusMm ?? 0,
      kerfMm: process.kerf,
      feedMmMin: process.feed,
      pierceDelaySec: process.pierceDelay,
    },
    machine: {
      rotaryAxis: machine.rotaryWord || 'A',
      bevelMode: machine.bevelMode ?? 'vertical',
      bevelLimitDeg: machine.bevelLimit ?? 45,
      chuckSide: machine.chuck ?? 'left',
      chuckKeepOutMm: machine.chuckKeepOut ?? 0,
      travelXMm: machine.travelX ?? 6000,
    },
    summary: {
      durationSec: Math.round((stats?.duration ?? 0) * 10) / 10,
      cutLengthMm: Math.round((stats?.cutLength ?? 0) * 10) / 10,
      pierces: stats?.pierces ?? 0,
    },
    layers: made.map(c => ({
      order: c.order,
      source: c.source,
      kind: c.kind,
      type: c.type,
      xMm: c.x ?? null,
    })),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}
