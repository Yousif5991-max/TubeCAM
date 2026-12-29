/** Job and machine in, everything the screens and Starfire G-code need out. */

import { createProfile, validateTube } from './profile.mjs';
import { buildCuts } from './toolpath.mjs';
import { buildSteps } from './program.mjs';
import { writeGcode, emitSafeGcode } from './gcode.mjs';
import { runChecks } from './checks.mjs';
import { MATERIALS, resolveProcess } from './materials.mjs';

export function createPlan(job, machine, formatLength = v => `${v} mm`) {
  if (!job || !job.tube || !Number.isFinite(job.tube.length) || job.tube.length <= 0) {
    throw new RangeError('Job tube length must be a positive number.');
  }
  validateTube(job.tube);
  if (!MATERIALS[job.tube.material]) {
    throw new RangeError(`Unknown material: ${job.tube.material}`);
  }
  const profile = createProfile(job.tube);
  const process = resolveProcess(job, machine);
  const { ends, cuts } = buildCuts(job, machine, process, profile);
  const { steps, duration } = buildSteps(cuts, machine, process, profile);
  const plan = { job, machine, process, profile, ends, cuts, steps, duration };
  const made = cuts.filter(c => !c.error);
  return {
    ...plan,
    checks: runChecks(plan, formatLength),
    stats: {
      duration,
      cutLength: made.reduce((sum, c) => sum + c.length, 0),
      pierces: made.length,
      weight: (profile.area * job.tube.length * MATERIALS[job.tube.material].density) / 1e6,
    },
  };
}

export const programFor = (plan, options) => writeGcode(plan, options);
export { emitSafeGcode };
