import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createPlan, emitSafeGcode, programFor } from '../src/engine/plan.mjs';
import { CONTROLLERS } from '../src/engine/gcode.mjs';
import { defaultJob, defaultMachine, newEnd, newOpening } from '../src/engine/defaults.mjs';
import {
  GcodeSafetyError,
  dryRunProgram,
  validateBeforeEmit,
  validateFeedAndKerf,
  validateMachineBounds,
  validatePierceCutPairing,
} from '../src/engine/safety.mjs';
import { startingProcess } from '../src/engine/materials.mjs';

const RAD = Math.PI / 180;
const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} expected ${b}, got ${a}`);

const starfireMachine = (patch = {}) => ({
  ...defaultMachine(),
  ...patch,
  starfire: {
    ...defaultMachine().starfire,
    ...(patch.starfire ?? {}),
  },
  head: {
    ...defaultMachine().head,
    ...(patch.head ?? {}),
  },
});

const jobWith = changes => ({
  ...defaultJob(),
  left: newEnd(),
  right: newEnd(),
  openings: [],
  ...changes,
});

function parseCutMoves(lines, word = 'A') {
  const pos = { X: 0, Y: 0, [word]: 0, B: 0, Z: 0 };
  const moves = [];
  let laserOn = false;
  let feedMode = 'G94';
  let units = 'mm';
  for (const raw of lines) {
    const text = (typeof raw === 'string' ? raw : raw.text).replace(/\([^)]*\)/g, '').replace(/^\s*N\d+\s+/i, '').trim();
    if (!text) continue;
    if (/\bG20\b/.test(text)) units = 'in';
    if (/\bG21\b/.test(text)) units = 'mm';
    if (/\bG93\b/.test(text)) feedMode = 'G93';
    if (/\bG94\b/.test(text)) feedMode = 'G94';
    if (text === 'M07') { laserOn = true; continue; }
    if (text === 'M08') { laserOn = false; continue; }
    if (/^G[01]\b/.test(text) && !/\bG53\b/.test(text)) {
      const from = { ...pos };
      for (const [, k, v] of text.matchAll(/([XYZABC])(-?[\d.]+)/g)) pos[k] = Number(v);
      const fMatch = text.match(/F([\d.]+)/);
      if (/^G1\b/.test(text) && laserOn && (pos.X !== from.X || pos.Y !== from.Y || pos[word] !== from[word] || pos.B !== from.B)) {
        moves.push({
          text,
          units,
          feedMode,
          f: fMatch ? Number(fMatch[1]) : null,
          dx: pos.X - from.X,
          dy: pos.Y - from.Y,
          dRot: pos[word] - from[word],
          dB: pos.B - from.B,
          dz: pos.Z - from.Z,
          b: pos.B,
        });
      }
    }
  }
  return moves;
}

test('Starfire-only 5-axis fiber laser metadata and defaults are registered cleanly', () => {
  assert.deepEqual(Object.keys(CONTROLLERS), ['starfire', 'fscut']);
  assert.equal(CONTROLLERS.starfire.extension, 'cnc');
  assert.equal(CONTROLLERS.starfire.on, 'M07');
  assert.equal(CONTROLLERS.starfire.off, 'M08');
  assert.deepEqual(CONTROLLERS.starfire.allowedRotaries, ['A', 'C']);

  const m = defaultMachine();
  assert.equal(m.controller, 'starfire');
  assert.equal(m.laserPowerKw, 2);
  assert.equal(m.bevelMode, 'vertical');
  assert.equal(m.bevelLimit, 45);
  assert.equal(m.head.sensingMode, 'internal');
  assert.equal(m.head.touchOff, false);
  assert.equal(m.starfire.g17, true);
  assert.equal(m.starfire.kerfCancel, true);
});

test('1-6 kW fiber laser cutting tables provide realistic parameters for mild/stainless/aluminium', () => {
  const mild2 = startingProcess({ material: 'mild', wall: 3 }, 2);
  assert.equal(mild2.assistGas, 'O2');
  assert.equal(mild2.kerf, 0.15);
  assert.equal(mild2.feed, 3200);

  const ss3 = startingProcess({ material: 'stainless', wall: 2 }, 3);
  assert.equal(ss3.assistGas, 'N2');
  assert.equal(ss3.feed, 20000);
  assert.ok(ss3.gasPressureBar >= 10);

  const al6 = startingProcess({ material: 'aluminium', wall: 1 }, 6);
  assert.equal(al6.assistGas, 'N2');
  assert.equal(al6.feed, 80000);
});

test('Starfire G94 emits valid 5-axis EIA G-code across round, square, and rect tubes in mm and inches', () => {
  const cases = [
    {
      label: '10mm round (mm)',
      job: {
        name: 'Small 10mm pin',
        tube: { shape: 'round', od: 10, width: 10, height: 10, corner: 1, wall: 1.5, length: 120, material: 'mild' },
        left: { ...newEnd('miter'), angle: 30 },
        right: newEnd('straight'),
        openings: [{ ...newOpening('hole', 60), size: 4 }],
        process: { kerf: 0.14 },
      },
      machine: starfireMachine({ leadIn: 1.5, overcut: 1 }),
    },
    {
      label: '60.3mm round (mm)',
      job: defaultJob(),
      machine: starfireMachine(),
    },
    {
      label: '60.3mm round (inches)',
      job: defaultJob(),
      machine: starfireMachine({ units: 'in' }),
    },
    {
      label: '40x40 square tube (mm)',
      job: jobWith({
        tube: { shape: 'square', od: 40, width: 40, height: 40, corner: 4, wall: 3, length: 240, material: 'stainless' },
        left: { ...newEnd('miter'), angle: 45 },
        openings: [{ ...newOpening('slot', 120), length: 30, width: 12 }],
      }),
      machine: starfireMachine({ laserPowerKw: 3 }),
    },
    {
      label: '60x40 rect tube (mm)',
      job: jobWith({
        tube: { shape: 'rect', od: 60, width: 60, height: 40, corner: 6, wall: 3, length: 280, material: 'aluminium' },
        openings: [{ ...newOpening('hole', 140), size: 16 }],
      }),
      machine: starfireMachine({ laserPowerKw: 2 }),
    },
  ];

  for (const { label, job, machine } of cases) {
    const plan = createPlan(job, machine);
    const out = emitSafeGcode(plan);
    assert.equal(out.extension, 'cnc', label);
    assert.equal(out.validation.ok, true, `${label}: ${out.validation.errors.map(e => e.text).join('; ')}`);

    const texts = out.lines.map(l => l.text);
    const expectedUnits = machine.units === 'in' ? 'G20' : 'G21';
    assert.ok(texts.includes(`${expectedUnits} G90 G17 G40 G94`), `${label} modal setup`);
    assert.ok(texts.includes('G54'), `${label} G54`);
    assert.ok(texts.includes(machine.units === 'in' ? 'G0 Y0.0000 B0.000' : 'G0 Y0.000 B0.000'), `${label} initial Y0 B0 home`);
    assert.ok(texts.includes('M07'), `${label} M07 laser on`);
    assert.ok(texts.includes('M08'), `${label} M08 laser off`);
    assert.equal(texts[texts.length - 1], 'M30', `${label} M30 end`);
    for (const line of texts) assert.match(line, /^[\x20-\x7e]+$/, `${label} ASCII only`);

    if (job.tube.shape === 'round') {
      const moves = parseCutMoves(out.lines, machine.rotaryWord);
      assert.ok(moves.length > 10, `${label} has cut moves`);
      const scale = machine.units === 'in' ? 1 / 25.4 : 1;
      for (const m of moves) {
        const dProg = Math.hypot(m.dx, m.dy, m.dRot, m.dB, m.dz);
        const dSurf = Math.hypot(m.dx / scale, m.dy / scale, m.dRot * RAD * plan.profile.radius);
        if (dSurf > 0.5 && dProg > 1e-4) {
          near((m.f * dSurf) / dProg, plan.process.feed, plan.process.feed * 0.03, `${label} surface speed`);
        }
      }
    }
  }
});

test('5-axis normal bevel mode emits real B tilts, safe tilt/untilt sequences, and enforces bevelLimit', () => {
  const bevelPlan = createPlan(
    jobWith({ left: { ...newEnd('miter'), angle: 35 }, right: newEnd('straight') }),
    starfireMachine({ bevelMode: 'normal', bevelLimit: 45, emitPowerWord: true }),
  );
  const out = emitSafeGcode(bevelPlan);
  assert.equal(out.validation.ok, true, out.validation.errors.map(e => e.text).join('; '));
  const texts = out.lines.map(l => l.text);
  assert.ok(texts.some(l => /^S\d+$/.test(l)), 'emits S power word when enabled');
  assert.ok(texts.some(l => /B-?\d+\.\d{3}/.test(l) && !l.includes('B0.000')), 'emits non-zero B bevel tilt');
  assert.ok(bevelPlan.steps.some(s => s.type === 'untilt'), 'returns B0 after bevel cut');
  assert.ok(Math.max(Math.abs(out.validation.dryRun.stats.bMin), Math.abs(out.validation.dryRun.stats.bMax)) > 30);

  // Exceeding bevelLimit blocks export deterministically
  const tooSteep = createPlan(
    jobWith({ left: { ...newEnd('miter'), angle: 60 }, right: newEnd('straight') }),
    starfireMachine({ bevelMode: 'normal', bevelLimit: 45 }),
  );
  assert.ok(tooSteep.checks.some(c => c.level === 'error' && c.code === 'bevel-limit-exceeded'));
  assert.throws(() => emitSafeGcode(tooSteep), GcodeSafetyError);

  // Bevel tilt envelope triggers chuck keep-out even when tip X is barely outside keepOut
  const nearChuck = createPlan(
    jobWith({ left: { ...newEnd('miter'), angle: 40 }, right: newEnd('none') }),
    starfireMachine({ bevelMode: 'normal', bevelLimit: 45, chuck: 'left', chuckKeepOut: 8, headRadius: 25 }),
  );
  assert.throws(() => emitSafeGcode(nearChuck), GcodeSafetyError);
});

test('Starfire supports all configurable parameters (model, G93, G04X, internal dwell, M02, lineNumbers, kerfCancel, C rotary, gas & height M-codes)', () => {
  const plan = createPlan(defaultJob(), starfireMachine({
    rotaryWord: 'C',
    rotaryUnits: 'mm',
    rotaryReverse: true,
    safeZ: -5,
    heightOn: 'M62 P0',
    heightOff: 'M63 P0',
    gasOn: 'M10',
    gasOff: 'M11',
    head: { ...defaultMachine().head, touchOff: true, sensingMode: 'capacitive' },
    starfire: {
      model: 'SF-2200S',
      feedMode: 'G93',
      dwellMode: 'G04X',
      lineNumbers: true,
      endCode: 'M02',
      kerfCancel: false,
      g17: true,
    },
  }));
  const out = emitSafeGcode(plan);
  assert.equal(out.validation.ok, true, out.validation.errors.map(e => e.text).join('; '));
  const execLines = out.lines.map(l => l.text).filter(t => !t.startsWith('('));
  assert.ok(execLines[0].startsWith('N10 '));
  assert.ok(execLines.some(t => t.endsWith('G21 G90 G17 G94')));
  assert.ok(execLines.some(t => t.endsWith('G53 G0 Z-5.000')));
  assert.ok(execLines.some(t => /G04 X/.test(t)));
  assert.ok(execLines.some(t => /\bG93\b/.test(t)));
  assert.ok(execLines.some(t => /\bM10\b/.test(t)) && execLines.some(t => /\bM11\b/.test(t)));
  assert.ok(execLines.some(t => /\bM62 P0\b/.test(t)) && execLines.some(t => /\bM63 P0\b/.test(t)));
  assert.ok(execLines.some(t => /G1 .*C-?\d/.test(t)));
  assert.ok(execLines[execLines.length - 1].endsWith('M02'));
});

test('5-axis safety validator catches rapid-while-tilted, unpaired gas/height, and deduplicates travel errors 1:1', () => {
  const plan = createPlan(defaultJob(), starfireMachine());
  const valid = emitSafeGcode(plan);
  const lines = valid.lines.map(l => l.text);

  // Rapid X while B is tilted must FAIL dry-run
  const tiltedRapid = [...lines.slice(0, -1), 'G0 Y0.000 B20.000', 'G0 X100.000', 'M30'];
  const trRes = dryRunProgram(plan, { lines: tiltedRapid, extension: 'cnc' });
  assert.equal(trRes.ok, false);
  assert.ok(trRes.errors.some(e => e.code === 'rapid-while-tilted'));

  // Gas & height pairing violations
  const gasMachine = starfireMachine({ gasOn: 'M10', gasOff: 'M11', heightOn: 'M62 P0', heightOff: 'M63 P0' });
  const preamble = ['G21 G90 G17 G40 G94', 'G54', 'M63 P0', 'M08', 'M11', 'G0 Z20.000', 'G0 Y0.000 B0.000', 'G0 X10.000 A0.000'];
  assert.equal(validatePierceCutPairing([...preamble, 'M07', 'G1 X20.000 F1000.0', 'M08', 'M30'], gasMachine).ok, false, 'laser without gas');
  assert.equal(validatePierceCutPairing([...preamble, 'M10', 'M07', 'M11', 'G1 X20.000 F1000.0', 'M08', 'M30'], gasMachine).ok, false, 'gas off while laser on');
  assert.equal(validatePierceCutPairing([...preamble, 'M10', 'M07', 'M62 P0', 'G1 X20.000 F1000.0', 'M08', 'M11', 'M30'], gasMachine).ok, false, 'height active at laser off');

  // Duplicate travel errors check: plan.checks errors and validateBeforeEmit errors match count cleanly!
  const shortTravel = createPlan(defaultJob(), starfireMachine({ travelX: 150 }));
  const checkErrs = shortTravel.checks.filter(c => c.level === 'error');
  const validated = validateBeforeEmit(shortTravel, programFor(shortTravel), { strict: false });
  assert.equal(validated.ok, false);
  assert.equal(validated.errors.length, checkErrs.length, `Expected exact dedupe: check=${checkErrs.length}, validated=${validated.errors.length}`);
});

test('Negative: bounds, feed/kerf/power/gas, prototype controllers, and malformed M-codes are rejected', () => {
  const badFeeds = [50, 95000, NaN];
  for (const feed of badFeeds) {
    const plan = createPlan(jobWith({ process: { feed } }), starfireMachine());
    assert.throws(() => emitSafeGcode(plan), GcodeSafetyError);
  }
  for (const kerf of [0.01, 5.0, NaN]) {
    const plan = createPlan(jobWith({ process: { kerf } }), starfireMachine());
    assert.throws(() => emitSafeGcode(plan), GcodeSafetyError);
  }
  for (const protoKey of ['toString', 'constructor', '__proto__', 'grbl', 'linuxcnc', 'mach']) {
    const plan = createPlan(defaultJob(), starfireMachine({ controller: protoKey }));
    assert.throws(() => emitSafeGcode(plan), GcodeSafetyError);
  }
  assert.throws(() => emitSafeGcode(createPlan(defaultJob(), starfireMachine({ gasOn: 'M10', gasOff: '' }))), GcodeSafetyError);
  assert.throws(() => emitSafeGcode(createPlan(defaultJob(), starfireMachine({ laserOn: 'M07\nM08' }))), GcodeSafetyError);
  assert.equal(validateFeedAndKerf(createPlan(jobWith({ process: { assistGas: 'CO2' } }), starfireMachine())).ok, false);
  assert.equal(validateMachineBounds(createPlan(defaultJob(), starfireMachine({ bevelLimit: 75 }))).ok, false);
});
