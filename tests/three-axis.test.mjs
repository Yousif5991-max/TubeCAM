import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultMachine, newEnd, newId, newOpening } from '../src/engine/defaults.mjs';
import { createPlan, emitSafeGcode } from '../src/engine/plan.mjs';
import { buildPlayback } from '../src/engine/playback.mjs';
import { validateBeforeEmit } from '../src/engine/safety.mjs';
import { buildSetupSheet } from '../src/engine/quality.mjs';

const hasAxisWord = (gcodeText, letter) => {
  const codeOnly = gcodeText.split('\n').map(l => l.replace(/\([^)]*\)/g, '')).join('\n');
  return new RegExp(`(?:^|\\s)${letter}[+-]?\\d`).test(codeOnly);
};

test('3-axis (X/Y nozzle + rotary chuck) emits zero B words across rect, square, and round jobs', () => {
  const base = defaultMachine();
  const m3 = { ...base, kinematics: '3-axis', emitZ: true, bevelMode: 'vertical', travelX: 6000, travelY: 150, chuckKeepOut: 120 };

  const rectJob = {
    id: newId(),
    name: '3-Axis Gate Post 60x40',
    tube: { shape: 'rect', od: 60, width: 60, height: 40, corner: 4, wall: 2.0, length: 900, material: 'mild' },
    left: newEnd('none'),
    right: { ...newEnd('miter'), angle: 30 },
    openings: [
      { ...newOpening('hole', 350), face: 'top', offset: 12, size: 12 },
      { ...newOpening('rect', 600), face: 'front', offset: 0, length: 40, width: 16, corner: 2 },
    ],
    process: {},
  };

  const plan = createPlan(rectJob, m3, mm => `${mm.toFixed(1)} mm`);
  const out = emitSafeGcode(plan);
  assert.equal(out.validation.ok, true, JSON.stringify(out.validation.errors));
  assert.equal(hasAxisWord(out.text, 'B'), false, '3-axis output must NEVER contain a B bevel word');
  assert.equal(hasAxisWord(out.text, 'Y'), true, '3-axis flat-face rect opening must move nozzle in Y');
  assert.equal(hasAxisWord(out.text, 'A'), true, '3-axis output must rotate chuck A');

  // Verify the top-face hole kept chuck A locked while moving nozzle laterally in Y!
  const holeCut = plan.cuts.find(c => c.type === 'hole');
  assert.ok(holeCut?.positions?.length > 2);
  const aValues = new Set(holeCut.positions.map(p => Math.round(p.a * 100)));
  assert.equal(aValues.size, 1, 'Flat-face hole on 3-axis must lock chuck A on the face');
  const ySpan = Math.max(...holeCut.positions.map(p => p.y)) - Math.min(...holeCut.positions.map(p => p.y));
  assert.ok(ySpan > 8, `Expected lateral Y nozzle stroke > 8 mm for 12 mm hole, got ${ySpan}`);

  // Verify closed-loop playback has 0 collisions & setup sheet identifies 3-axis mode
  const pb = buildPlayback(plan, out);
  assert.equal(pb.collisions.length, 0, JSON.stringify(pb.collisions));
  assert.match(buildSetupSheet(plan, out.text), /3-Axis \(X\/Y nozzle \+ rotary chuck, no B bevel\)/);
});

test('3-axis with emitZ=false omits both B and Z words cleanly', () => {
  const base = defaultMachine();
  const m3NoZ = { ...base, kinematics: '3-axis', emitZ: false, bevelMode: 'vertical', travelX: 6000, travelY: 150, chuckKeepOut: 120 };
  const job = {
    id: newId(),
    name: '3-Axis Internal Follower',
    tube: { shape: 'round', od: 50, width: 50, height: 50, corner: 4, wall: 2.0, length: 600, material: 'mild' },
    left: newEnd('none'),
    right: newEnd('straight'),
    openings: [{ ...newOpening('hole', 300), size: 14 }],
    process: {},
  };
  const plan = createPlan(job, m3NoZ, mm => `${mm.toFixed(1)} mm`);
  const out = emitSafeGcode(plan);
  assert.equal(out.validation.ok, true, JSON.stringify(out.validation.errors));
  assert.equal(hasAxisWord(out.text, 'B'), false, '3-axis must emit zero B words');
  assert.equal(hasAxisWord(out.text, 'Z'), false, 'emitZ=false must emit zero Z words');
});

test('3-axis safety gate rejects injected B words and normal bevel mode', () => {
  const base = defaultMachine();
  const m3Bad = { ...base, kinematics: '3-axis', bevelMode: 'normal', travelX: 6000, travelY: 150 };
  const job = {
    id: newId(),
    name: '3-Axis Guard Test',
    tube: { shape: 'round', od: 50, width: 50, height: 50, corner: 4, wall: 2.0, length: 600, material: 'mild' },
    left: newEnd('none'),
    right: newEnd('straight'),
    openings: [],
    process: {},
  };
  const badPlan = createPlan(job, m3Bad);
  const badRes = validateBeforeEmit(badPlan, { lines: [{ text: 'G21 G90 G40 G94' }, { text: 'G0 B15.000' }, { text: 'M30' }] });
  assert.ok(badRes.errors.some(e => e.code === 'bevel-not-supported-3axis'), 'Expected bevel-not-supported-3axis');
  assert.ok(badRes.errors.some(e => e.code === 'unexpected-b-axis'), 'Expected unexpected-b-axis');
});
