import assert from 'node:assert/strict';
import test from 'node:test';
import { SAMPLE_JOBS, defaultMachine } from '../src/engine/defaults.mjs';
import { createPlan, emitSafeGcode } from '../src/engine/plan.mjs';
import { buildPlayback } from '../src/engine/playback.mjs';
import { programChecksum } from '../src/engine/quality.mjs';

test('all built-in SAMPLE_JOBS emit safe G-code with zero safety errors or collisions', () => {
  assert.ok(SAMPLE_JOBS.length >= 3, 'Expected at least 3 built-in sample jobs');
  for (const sample of SAMPLE_JOBS) {
    const base = defaultMachine();
    const machine = {
      ...base,
      ...sample.machinePatch,
      starfire: { ...base.starfire, ...(sample.machinePatch.starfire ?? {}) },
    };
    const job = sample.buildJob();
    const plan = createPlan(job, machine, mm => `${mm.toFixed(1)} mm`);
    const result = emitSafeGcode(plan);
    assert.equal(result.validation.ok, true, `${sample.id} validation failed`);
    assert.equal(result.validation.errors.length, 0, `${sample.id} validation errors: ${JSON.stringify(result.validation.errors)}`);
    assert.ok(result.text.length > 200, `${sample.id} emitted unexpectedly short G-code`);
    const pb = buildPlayback(result.text, plan);
    assert.equal(pb.collisions.length, 0, `${sample.id} playback collisions: ${JSON.stringify(pb.collisions)}`);
    const hash = programChecksum(result.text);
    assert.match(hash, /^[0-9A-F]{8}$/, `${sample.id} invalid checksum`);
  }
});
