import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlan, emitSafeGcode } from '../src/engine/plan.mjs';
import { writeGcode } from '../src/engine/gcode.mjs';
import { defaultJob, defaultMachine } from '../src/engine/defaults.mjs';
import { estimateCutPhysics } from '../src/engine/process-physics.mjs';

function planFor(controller, dwellMode) {
  const machine = defaultMachine();
  const job = defaultJob();
  return createPlan(
    { ...job, tube: { ...job.tube, material: 'mild', wall: 3 }, process: { ...job.process, laserPowerKw: 3, pierceDelay: 0.5 } },
    { ...machine, controller, laserOn: '', laserOff: '', starfire: { ...machine.starfire, dwellMode } },
  );
}

test('FSCUT export rejects Starfire internal pierce timing and accepts explicit dwell', () => {
  const bad = planFor('fscut', 'internal');
  assert.ok(writeGcode(bad).validation.errors.some(e => e.code === 'invalid-fscut-dwell'));
  assert.throws(() => emitSafeGcode(bad));
  assert.match(emitSafeGcode(planFor('fscut', 'G04P')).text, /M03\nG04 P0\.5/);
  assert.match(emitSafeGcode(planFor('fscut', 'G04X')).text, /M03\nG04 X0\.5/);
  const starfire = emitSafeGcode(planFor('starfire', 'internal')).text;
  assert.match(starfire, /^M07$/m);
  assert.doesNotMatch(starfire, /^G04 /m);
});

test('Nitrogen pressure is not judged against an oxygen baseline', () => {
  const plan = planFor('fscut', 'G04P');
  for (const gasPressureBar of [0.3, 0.6, 12]) {
    const result = estimateCutPhysics({ ...plan, process: { ...plan.process, assistGas: 'N2', gasPressureBar } });
    assert.equal(result.drossRisk, 'unknown');
    assert.ok(result.hints.some(h => h.includes('No N2 pressure baseline')));
    assert.ok(!result.hints.some(h => h.includes('raise toward')));
  }
  const stainless = defaultJob();
  const p = createPlan({ ...stainless, tube: { ...stainless.tube, material: 'stainless', wall: 2 }, process: { laserPowerKw: 3, assistGas: 'N2', gasPressureBar: 0.3 } }, defaultMachine());
  assert.equal(estimateCutPhysics(p).drossRisk, 'high');
});
