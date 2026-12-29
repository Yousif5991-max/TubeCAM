#!/usr/bin/env node
/**
 * CLI bridge: imports a real SolidWorks-exported STEP / IGES / BREP file using
 * OpenCascade WASM (`occt-import-js`), converts it to a TubeCAM part, validates
 * it for a 5-axis Starfire fiber-laser tube cutter, and optionally emits `.cnc`
 * plus a shop-floor `-setup.txt` sheet.
 *
 * Usage:
 *   node scripts/import-step.mjs <input.step|iges|brep> [--out dir] [--power 2] [--bevel normal]
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { importCadFileAsync } from '../src/engine/cad-import.mjs';
import { defaultMachine } from '../src/engine/defaults.mjs';
import { createPlan, emitSafeGcode } from '../src/engine/plan.mjs';
import { buildSetupSheet, programChecksum } from '../src/engine/quality.mjs';

const args = process.argv.slice(2);
const input = args.find(a => !a.startsWith('--'));
if (!input) {
  console.error('Usage: node scripts/import-step.mjs <part.step|part.igs|part.brep> [--out dist/out] [--power 2] [--bevel vertical|normal]');
  process.exit(1);
}

const flag = (name, fallback) => {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const bytes = await readFile(input);
const res = await importCadFileAsync(basename(input), new Uint8Array(bytes));
if (!res.ok) {
  console.error(`Import failed (${res.format}): ${res.error}`);
  process.exit(1);
}

console.log(`Kernel:   ${res.kernelVersion ?? res.kernel}`);
console.log(`Format:   ${res.format.toUpperCase()} (${res.partCount ?? 1} part(s))`);
console.log(`Tube:     ${res.job.name} -> ${res.job.tube.shape}, wall=${res.job.tube.wall} mm, L=${res.job.tube.length} mm`);
if (res.totalBrepFaces !== undefined) {
  console.log(`B-rep:    ${res.totalBrepFaces} faces, ${res.totalTriangles} triangles`);
}
for (const w of res.warnings ?? []) console.log(`Note:     ${w}`);

const machine = {
  ...defaultMachine(),
  laserPowerKw: Number(flag('--power', '2')),
  bevelMode: flag('--bevel', 'vertical'),
};
const plan = createPlan(res.job, machine);
const outDir = flag('--out', null);
if (outDir) {
  await mkdir(outDir, { recursive: true });
  const stem = res.job.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'part';
  const safe = emitSafeGcode(plan);
  const sheet = buildSetupSheet(plan, safe.text);
  await writeFile(join(outDir, `${stem}.cnc`), safe.text);
  await writeFile(join(outDir, `${stem}-setup.txt`), sheet);
  console.log(`Saved:    ${join(outDir, `${stem}.cnc`)}  [CRC32-FNV: ${programChecksum(safe.text)}]`);
  console.log(`Saved:    ${join(outDir, `${stem}-setup.txt`)}`);
} else {
  console.log(`Dry-run:  ${plan.stats.pierces} pierces, ${plan.stats.cutLength.toFixed(1)} mm cut, ${plan.checks.filter(c => c.level === 'error').length} errors`);
}
