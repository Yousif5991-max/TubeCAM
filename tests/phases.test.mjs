/** Tests for Phases A (closed-loop playback), B (STEP/IGES import), and C (nesting, quoting, setup sheet). */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { COMMON_SIZES, EGYPT_MACHINE_PRESETS, defaultJob, defaultMachine, newEnd } from '../src/engine/defaults.mjs';
import { createPlan, emitSafeGcode } from '../src/engine/plan.mjs';
import { buildPlayback, samplePlayback, stepBlock } from '../src/engine/playback.mjs';
import { detectCadFormat, importCadFile } from '../src/engine/cad-import.mjs';
import { buildCutListCsv, estimateQuote, nestJobs } from '../src/engine/nesting.mjs';
import { buildSetupSheet, programChecksum } from '../src/engine/quality.mjs';
import { FSCUT_MANIFEST_SCHEMA, buildFscutManifest } from '../src/engine/fscut-manifest.mjs';
import { estimateCutPhysics } from '../src/engine/process-physics.mjs';
import { KERNEL_REGISTRY, resolveKernelSpec } from '../src/engine/kernel-contract.mjs';
import { checkTwinClearance, createMachineTwinSpec, estimateMoveTimeSec } from '../src/engine/digital-twin.mjs';

test('Phase A: closed-loop playback parses actual Starfire .cnc and detects collisions', () => {
  const job = { ...defaultJob(), left: { ...newEnd('miter'), angle: 35 }, right: newEnd('straight') };
  const machine = { ...defaultMachine(), bevelMode: 'normal', bevelLimit: 45, chuckKeepOut: 0 };
  const plan = createPlan(job, machine);
  const out = emitSafeGcode(plan);
  const pb = buildPlayback(plan, out);

  assert.equal(pb.source, 'cnc');
  assert.ok(pb.duration > 1);
  assert.ok(pb.frames.length > 50);
  assert.ok(pb.rapidSegments.length >= 1);
  assert.equal(pb.collisions.length, 0);
  assert.ok(pb.maxTilt > 30);

  const mid = samplePlayback(pb, pb.duration * 0.5);
  assert.ok(mid.lineNumber >= 1);
  assert.equal(typeof mid.text, 'string');
  const nextT = stepBlock(pb, 0, 1);
  assert.ok(nextT > 0);
  assert.ok(stepBlock(pb, nextT + 0.1, -1) < nextT + 0.1);

  // Tampered G-code: rapid X while tilted MUST trigger collision in closed-loop playback
  const tampered = [...out.lines.slice(0, -1), { text: 'G0 B25.000', op: -1 }, { text: 'G0 X100.000', op: -1 }, { text: 'M30', op: -1 }];
  const pbBad = buildPlayback(plan, { lines: tampered });
  assert.ok(pbBad.collisions.some(c => c.kind === 'tilted-rapid'));

  // Tampered G-code: rapid X while laser ON MUST trigger collision
  const laserRapid = [{ text: 'G21 G90 G17 G40 G94', op: -1 }, { text: 'M07', op: -1 }, { text: 'G0 X50.000', op: -1 }, { text: 'M08', op: -1 }, { text: 'M30', op: -1 }];
  assert.ok(buildPlayback(plan, { lines: laserRapid }).collisions.some(c => c.kind === 'laser-rapid'));
});

test('Phase B: STEP/IGES importer extracts tube features and handles SolidWorks binary honestly', () => {
  assert.equal(detectCadFormat('bracket.sldprt', ''), 'solidworks');
  assert.equal(detectCadFormat('frame.SLDASM', ''), 'solidworks');
  const sw = importCadFile('bracket.sldprt', 'binary');
  assert.equal(sw.ok, false);
  assert.equal(sw.format, 'solidworks');
  assert.match(sw.error, /STEP AP214\/AP242/i);

  const sampleStep = [
    'ISO-10303-21;',
    'DATA;',
    "#1=SI_UNIT(.MILLI.,.METRE.);",
    "#2=PRODUCT('BRACE-01','Handrail Tube','');",
    "#10=CARTESIAN_POINT('',(0.0,-30.15,-30.15));",
    "#11=CARTESIAN_POINT('',(500.0,30.15,30.15));",
    "#12=CARTESIAN_POINT('',(250.0,0.0,30.15));",
    "#20=AXIS2_PLACEMENT_3D('',#10,#99,#98);",
    "#21=AXIS2_PLACEMENT_3D('',#12,#99,#98);",
    "#30=CYLINDRICAL_SURFACE('',#20,30.15);",
    "#31=CYLINDRICAL_SURFACE('',#20,26.95);",
    "#32=CIRCLE('',#21,8.0);",
    'ENDSEC;',
  ].join('\n');
  const res = importCadFile('handrail.step', sampleStep);
  assert.equal(res.ok, true);
  assert.equal(res.format, 'step');
  assert.equal(res.job.name, 'Handrail Tube');
  assert.equal(res.job.tube.shape, 'round');
  assert.equal(res.job.tube.length, 500);
  assert.ok(Math.abs(res.job.tube.od - 60.3) < 0.1);
  assert.ok(Math.abs(res.job.tube.wall - 3.2) < 0.1);
  assert.equal(res.detectedHoles, 1);
  assert.equal(res.job.openings[0].size, 16);

  const sampleIges = [
    '                                                                        S      1',
    '110,0.0,0.0,0.0,400.0,40.0,20.0;                                        P      1',
  ].join('\n');
  const iges = importCadFile('box.igs', sampleIges);
  assert.equal(iges.ok, true);
  assert.equal(iges.format, 'iges');
  assert.equal(iges.job.tube.length, 400);
});

test('Phase C: 1D bar nesting, common-line savings, quoting, and setup sheet checksum', () => {
  const j1 = { ...defaultJob(), id: 'a', left: newEnd('straight'), right: newEnd('straight'), tube: { ...defaultJob().tube, length: 2800 }, qty: 2 };
  const j2 = { ...defaultJob(), id: 'b', left: newEnd('straight'), right: newEnd('straight'), tube: { ...defaultJob().tube, length: 1500 }, qty: 1 };
  const big = { ...defaultJob(), id: 'c', tube: { ...defaultJob().tube, length: 7000 } };

  const nested = nestJobs([j1, j2, big], { stockLength: 6000, chuckAllowance: 120, gap: 5 });
  assert.equal(nested.length, 1);
  assert.equal(nested[0].barCount, 2);
  assert.equal(nested[0].oversized.length, 1);
  assert.ok(nested[0].utilizationPct > 40);
  assert.ok(nested[0].savedGapsMm > 0);

  const plan = createPlan(defaultJob(), defaultMachine());
  const out = emitSafeGcode(plan);
  const quote = estimateQuote(plan);
  assert.ok(quote.weightKg > 0 && quote.gasLiters > 0 && quote.total > quote.setupCost);

  const hash1 = programChecksum(out.text);
  assert.match(hash1, /^[0-9A-F]{8}$/);
  assert.equal(hash1, programChecksum(out.text));
  const sheet = buildSetupSheet(plan, out.text);
  assert.ok(sheet.includes(hash1));
  assert.ok(sheet.includes('Starfire SF-2100C'));
  assert.ok(sheet.includes('SINGLE-BLOCK DRY RUN'));
  assert.ok(sheet.includes('تشغيل تجريبي'));
});

test('Egypt market presets, 6 m stock sizes, and Excel CSV cut list export', () => {
  assert.ok(COMMON_SIZES.square.some(s => s.width === 20));
  assert.ok(COMMON_SIZES.rect.some(r => r.width === 50 && r.height === 25));
  assert.ok(COMMON_SIZES.rect.some(r => r.width === 60 && r.height === 30));

  for (const preset of EGYPT_MACHINE_PRESETS) {
    const base = defaultMachine();
    const machine = { ...base, ...preset.patch, starfire: { ...base.starfire, ...preset.patch.starfire } };
    const safeJob = {
      ...defaultJob(),
      tube: { ...defaultJob().tube, length: 800 },
      left: newEnd('none'),
      right: { ...newEnd('miter'), angle: 30 },
      openings: [],
    };
    const plan = createPlan(safeJob, machine);
    const out = emitSafeGcode(plan);
    assert.equal(out.extension, preset.patch.controller === 'fscut' ? 'nc' : 'cnc');
    assert.equal(out.validation.ok, true, `${preset.id} failed validation`);
    assert.equal(machine.travelX, 6000);
  }

  const j = { ...defaultJob(), name: 'Gate, "Post" A', left: newEnd('straight'), right: newEnd('straight'), tube: { ...defaultJob().tube, length: 1200 }, qty: 2 };
  const nested = nestJobs([j], { stockLength: 6000, chuckAllowance: 120, gap: 5 });
  const csv = buildCutListCsv(nested, 6000);
  const rows = csv.trim().split('\n');
  assert.equal(rows.length, 3);
  assert.match(rows[0], /Profile,Material,Bar #/);
  assert.match(rows[1], /"Gate, ""Post"" A"/);
});

test('FSCUT manifest, analytical laser physics estimator, kernel contract, and machine digital twin', () => {
  const fscutMachine = { ...defaultMachine(), controller: 'fscut', laserPowerKw: 3, bevelMode: 'normal', chuckKeepOut: 0 };
  const plan = createPlan(defaultJob(), fscutMachine);
  const out = emitSafeGcode(plan);
  assert.equal(out.extension, 'nc');
  assert.match(out.text, /\bM03\b/);
  assert.match(out.text, /\bM05\b/);

  const manifest = JSON.parse(buildFscutManifest(plan, out.text));
  assert.equal(manifest.schema, FSCUT_MANIFEST_SCHEMA);
  assert.equal(manifest.controller, 'fscut');
  assert.equal(manifest.checksumCrc32Fnv, programChecksum(out.text));
  assert.ok(manifest.layers.length >= 6);

  const physOk = estimateCutPhysics(plan);
  assert.equal(physOk.model, 'analytical-v1 (not CFD/FEA)');
  assert.ok(physOk.heatInputJmm > 0 && physOk.wallEnergyJmm2 > 0);

  const badPlan = { ...plan, process: { ...plan.process, feed: 500, pierceDelay: 0.05, assistGas: 'O2', gasPressureBar: 3.0 } };
  const physBad = estimateCutPhysics(badPlan);
  assert.equal(physBad.drossRisk, 'high');
  assert.equal(physBad.pierceRisk, 'high');
  assert.ok(physBad.hints.length >= 2);

  assert.equal(resolveKernelSpec(['step', 'iges']).id, 'occt-wasm');
  assert.equal(resolveKernelSpec(['booleanOps', 'filletChamfer']).id, 'occt-native');
  assert.equal(resolveKernelSpec(['sldprt']).id, 'parasolid');
  assert.ok(KERNEL_REGISTRY['occt-wasm'].capabilities.step);

  const twin = createMachineTwinSpec({ ...defaultMachine(), chuckKeepOut: 120, headRadius: 25, bevelLimit: 45 });
  assert.equal(twin.meshSlots.frontChuck, null);
  assert.equal(checkTwinClearance({ x: 300, y: 0, b: 20 }, twin, 800).ok, true);
  assert.equal(checkTwinClearance({ x: 125, y: 0, b: 45 }, twin, 800).ok, false);
  assert.ok(estimateMoveTimeSec(100, 10000, 8000) > 0.5);
});
