import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createProfile } from '../src/engine/profile.mjs';
import { createPlan, programFor } from '../src/engine/plan.mjs';
import { defaultJob, defaultMachine, newEnd, newOpening } from '../src/engine/defaults.mjs';
import { MAX_TOTAL_CUTS } from '../src/engine/limits.mjs';
import { buildTubeMesh } from '../src/engine/mesh.mjs';
import { readRequest } from '../src/assistant/reader.mjs';
import { applyOps } from '../src/assistant/ops.mjs';
import { explain } from '../src/assistant/claude.mjs';
import * as format from '../src/state/format.mjs';
import { isStorageFallback } from '../src/state/host.mjs';

const job = changes => ({ ...defaultJob(), left: newEnd(), right: newEnd(), openings: [], ...changes });
const gcodeLines = (j, m = defaultMachine()) => programFor(createPlan(j, m)).lines.map(l => l.text);

test('Critical #1: emits laser-off, safe Z retract, and Y0 B0 before first rapid X/rotary move', () => {
  const lines = gcodeLines(defaultJob(), defaultMachine());
  const firstRapidXA = lines.findIndex(l => /^G0 [XAC]/.test(l));
  const laserOffIdx = lines.indexOf('M08');
  const retractZIdx = lines.findIndex(l => /^G0 Z/.test(l));
  const homeYBIdx = lines.indexOf('G0 Y0.000 B0.000');
  assert.ok(laserOffIdx > 0 && laserOffIdx < firstRapidXA, 'laser off before first rapid travel');
  assert.ok(retractZIdx > laserOffIdx && retractZIdx < firstRapidXA, 'safe Z retract before first rapid travel');
  assert.ok(homeYBIdx > retractZIdx && homeYBIdx < firstRapidXA, 'Y0 B0 home before first rapid X/rotary travel');

  const withSafeZ = gcodeLines(defaultJob(), { ...defaultMachine(), safeZ: -5 });
  const g53Idx = withSafeZ.findIndex(l => l.startsWith('G53 G0 Z-5.000'));
  const firstRapid2 = withSafeZ.findIndex(l => /^G0 [XAC]/.test(l));
  assert.ok(g53Idx > 0 && g53Idx < firstRapid2, 'G53 machine-Z retract emitted before first rapid travel');
});

test('Critical #1: chuckKeepOut blocks cuts entering the chuck keep-out zone', () => {
  const plan = createPlan(
    job({ left: newEnd('none'), right: newEnd('none'), openings: [{ ...newOpening('hole', 30), size: 12 }] }),
    { ...defaultMachine(), chuck: 'left', chuckKeepOut: 50 },
  );
  assert.ok(plan.checks.some(c => c.level === 'error' && /chuck keep-out/i.test(c.text)));
});

test('Critical #2: emits G54 and omits unconditional G92.1 to preserve operator X/rotary zeros', () => {
  const noTouch = gcodeLines(defaultJob(), { ...defaultMachine(), head: { ...defaultMachine().head, touchOff: false } });
  assert.ok(noTouch.includes('G54'));
  assert.ok(!noTouch.includes('G92.1'), 'must not emit G92.1 when touch-off is disabled');

  const withTouch = gcodeLines(defaultJob(), defaultMachine());
  assert.ok(withTouch.includes('G54'));
  assert.ok(!withTouch.includes('G92.1'), 'must not emit G92.1 which wipes X/rotary offsets');
  assert.ok(withTouch.some(l => /G54/.test(l) && l.startsWith('(')));
});

test('High #3: overlapping and out-of-bounds openings are blocking errors', () => {
  const overlap = createPlan(job({
    openings: [
      { ...newOpening('hole', 120), size: 20 },
      { ...newOpening('hole', 128), size: 20 },
    ],
  }), defaultMachine());
  assert.ok(overlap.checks.some(c => c.level === 'error' && /Overlaps another opening/.test(c.text)));

  const oob = createPlan(job({
    left: newEnd('none'),
    right: newEnd('none'),
    openings: [{ ...newOpening('hole', 2), size: 16 }],
  }), defaultMachine());
  assert.ok(oob.checks.some(c => c.level === 'error' && /Extends outside the tube length/.test(c.text)));
});

test('High #4: dynamic probe distance extends past 60 mm on narrow rectangular tubes and warns', () => {
  const narrowRect = job({
    tube: { ...defaultJob().tube, shape: 'rect', width: 120, height: 20, corner: 3, wall: 3, length: 300 },
    left: newEnd('none'),
    right: newEnd('none'),
    openings: [{ ...newOpening('hole', 150), size: 10, face: 'top' }],
  });
  const machine = { ...defaultMachine(), head: { ...defaultMachine().head, touchOff: true, sensingMode: 'capacitive', probeDistance: 40 } };
  const plan = createPlan(narrowRect, machine);
  assert.ok(plan.checks.some(c => c.level === 'warn' && /Search distance/.test(c.text)));
  const probeLine = programFor(plan).lines.map(l => l.text).find(l => l.startsWith('G38.2 Z'));
  const zVal = Math.abs(Number(probeLine.match(/Z(-?[\d.]+)/)[1]));
  assert.ok(zVal > 60, `Expected extended probe distance > 60 mm, got ${zVal}`);
});

test('High #5: Starfire-only controller and rotary axis compatibility is enforced', () => {
  const badGrbl = createPlan(defaultJob(), { ...defaultMachine(), controller: 'grbl', rotaryWord: 'A' });
  assert.ok(badGrbl.checks.some(c => c.level === 'error' && /Only Starfire/.test(c.text)));

  const badRotary = createPlan(defaultJob(), { ...defaultMachine(), controller: 'starfire', rotaryWord: 'Y' });
  assert.ok(badRotary.checks.some(c => c.level === 'error' && /rotary axis/i.test(c.text)));
});

test('High #6: rotary travel limit error and unwindRotary behavior', () => {
  const limited = createPlan(defaultJob(), { ...defaultMachine(), rotaryLimit: 360, unwindRotary: false });
  assert.ok(limited.checks.some(c => c.level === 'error' && /Rotary travel reaches/.test(c.text)));

  const unwound = createPlan(defaultJob(), { ...defaultMachine(), rotaryLimit: 720, unwindRotary: true });
  const lines = programFor(unwound).lines.map(l => l.text);
  assert.ok(lines.some(l => /Unwind rotary axis/.test(l)) || !unwound.checks.some(c => /Rotary travel reaches/.test(c.text)));
});

test('Medium #11, #12, #13: custom laser/height/gas M-codes, Starfire G04 dwell, and G17/G40 setup order', () => {
  const custom = gcodeLines(defaultJob(), {
    ...defaultMachine(),
    laserOn: 'M7',
    laserOff: 'M9',
    heightOn: 'M62 P0',
    heightOff: 'M63 P0',
    gasOn: 'M10',
    gasOff: 'M11',
  });
  assert.ok(custom.includes('M7') && custom.includes('M9') && custom.includes('M62 P0') && custom.includes('M63 P0') && custom.includes('M10') && custom.includes('M11'));

  const dwellX = gcodeLines(job({ process: { pierceDelay: 0.4 } }), {
    ...defaultMachine(),
    starfire: { ...defaultMachine().starfire, dwellMode: 'G04X' },
  });
  assert.ok(dwellX.includes('G04 X0.4'));

  const mmSetup = gcodeLines(defaultJob(), defaultMachine());
  assert.ok(mmSetup.includes('G21 G90 G17 G40 G94'));
  assert.ok(gcodeLines(defaultJob(), { ...defaultMachine(), units: 'in' }).includes('G20 G90 G17 G40 G94'));
});

test('Medium #14: engine-level dimension validation rejects invalid tube geometry', () => {
  assert.throws(() => createProfile({ shape: 'round', od: 0, wall: 2 }), RangeError);
  assert.throws(() => createProfile({ shape: 'round', od: 20, wall: 10 }), RangeError);
  assert.throws(() => createProfile({ shape: 'rect', width: NaN, height: 40, corner: 4, wall: 2 }), RangeError);
  assert.throws(() => createPlan(job({ tube: { ...defaultJob().tube, length: -10 } }), defaultMachine()), RangeError);
});

test('Medium #15: applyOps reports explicit warnings when clamping out-of-range values', () => {
  const res = applyOps(defaultJob(), [{ op: 'end', target: 'left', set: { type: 'miter', angle: 500 } }]);
  assert.ok(res.warnings.length > 0 && /clamped/i.test(res.warnings[0]));
});

test('Medium #16: parser handles negatives, position-filtered remove/edit, metric pipe, and comma thousands', () => {
  const baseJob = { ...defaultJob(), tube: { ...defaultJob().tube, length: 400 } };
  const [slot, holes] = baseJob.openings;

  // Position-filtered remove
  const rem = readRequest('remove the hole at 205', baseJob);
  assert.deepEqual(rem.ops, [{ op: 'remove', target: holes.id }]);

  // Comma-formatted thousands
  const big = readRequest('make it 1,000 mm long', baseJob);
  assert.equal(big.ops[0].set.length, 1000);

  // Metric pipe should NOT trigger nominal inch pipe lookup
  const metricPipe = readRequest('pipe 25.4 mm', baseJob);
  assert.equal(metricPipe.ops[0].set.od, 25.4);

  // Inch nominal pipe still maps 2 inch -> 60.3 mm
  const inchPipe = readRequest('2 inch pipe', baseJob);
  assert.equal(inchPipe.ops[0].set.od, 60.3);

  // Negative sign preserved (e.g. turned -20 degrees)
  const neg = readRequest('add a slot 40x12 turned -20 deg at 100', baseJob);
  assert.equal(neg.ops[0].set.turn, -20);
  assert.ok(slot.id);
});

test('Medium #17 & Low #21, #22, #24, #25, #26: checks, lead-out, material wall, and MAX_TOTAL_CUTS', () => {
  // #17 steep rectangular bevel > 45 deg
  const flatRect = createPlan(job({
    tube: { ...defaultJob().tube, shape: 'rect', width: 120, height: 20, corner: 2, wall: 3, length: 300 },
  }), defaultMachine());
  assert.ok(flatRect.checks.some(c => c.level === 'warn' && /lean up to.*corners/i.test(c.text)));

  // #21 slot length < width + rectangular branch hole warning
  const geomWarns = createPlan(job({
    tube: { ...defaultJob().tube, shape: 'rect', width: 60, height: 40, corner: 4, wall: 3, length: 300 },
    openings: [
      { ...newOpening('slot', 100), length: 10, width: 20 },
      { ...newOpening('branch', 200), size: 20, angle: 60 },
    ],
  }), defaultMachine());
  assert.ok(geomWarns.checks.some(c => c.level === 'warn' && /Slot length is shorter/.test(c.text)));
  assert.ok(geomWarns.checks.some(c => c.level === 'warn' && /Branch hole intersection/.test(c.text)));

  // #22 head height cross-checks
  const badHead = createPlan(defaultJob(), {
    ...defaultMachine(),
    head: { ...defaultMachine().head, pierceHeight: 1.0, cutHeight: 2.0, clearance: 1.0 },
  });
  assert.ok(badHead.checks.some(c => c.level === 'error' && /Pierce height/.test(c.text)));
  assert.ok(badHead.checks.some(c => c.level === 'error' && /Clearance/.test(c.text)));

  // #24 optional lead-out adds an extra point to cut path
  const noLeadOut = createPlan(defaultJob(), { ...defaultMachine(), leadOut: 0 });
  const withLeadOut = createPlan(defaultJob(), { ...defaultMachine(), leadOut: 3 });
  assert.equal(withLeadOut.cuts[0].path.length, noLeadOut.cuts[0].path.length + 1);

  // #25 wall thickness outside 2 kW mild steel fiber-laser cut table (1-6 mm)
  const thickWall = createPlan(job({ tube: { ...defaultJob().tube, wall: 8.0, material: 'mild' } }), defaultMachine());
  assert.ok(thickWall.checks.some(c => c.level === 'warn' && /cut table/.test(c.text)));

  // #26 MAX_TOTAL_CUTS cap
  const many = createPlan(job({
    tube: { ...defaultJob().tube, length: 5000 },
    openings: [{ ...newOpening('hole', 50), size: 8, count: MAX_TOTAL_CUTS + 5, pitch: 20 }],
  }), defaultMachine());
  assert.ok(many.checks.some(c => c.level === 'error' && /Too many cuts/.test(c.text)));
});

test('Low #27 & #28: mesh overlapping gaps, host fallback, dead code removal, and 404 explain', () => {
  // Overlapping holes in buildTubeMesh
  const p = createProfile({ shape: 'round', od: 60, wall: 3 });
  const loop1 = [{ s: -5, x: 50 }, { s: 5, x: 50 }, { s: 5, x: 70 }, { s: -5, x: 70 }];
  const loop2 = [{ s: -5, x: 60 }, { s: 5, x: 60 }, { s: 5, x: 80 }, { s: -5, x: 80 }];
  const m = buildTubeMesh(p, () => 0, () => 200, [loop1, loop2]);
  assert.ok(m.outer.index.length > 0);

  // Dead code removal (#28)
  assert.equal('fromShown' in format, false);

  // Storage fallback helper (#27)
  assert.equal(typeof isStorageFallback(), 'boolean');

  // 404 error explanation (#28)
  assert.match(explain({ status: 404, message: 'not_found_error' }), /404/);
});
