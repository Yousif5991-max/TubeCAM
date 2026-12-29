/**
 * Machine digital-twin specification & kinematic collision envelope contract.
 *
 * Defines chucks, jaw grip zones, steady-rests, enclosure limits, servo
 * acceleration/jerk bounds, and optional STL/GLB mesh slots so TubeCAM can
 * upgrade from parametric envelopes to full CAD machine twins without
 * rewriting the toolpath or safety layers.
 */

const RAD = Math.PI / 180;

/** Builds a structured digital-twin spec from the active machine settings. */
export function createMachineTwinSpec(machine = {}) {
  const travelX = Math.max(100, Number(machine.travelX) || 6000);
  const travelY = Math.max(10, Number(machine.travelY) || 150);
  const keepOut = Math.max(0, Number(machine.chuckKeepOut) || 0);
  const headRadius = Math.max(0, Number(machine.headRadius) || 20);
  const bevelLimit = Math.max(0, Number(machine.bevelLimit) || 45);
  const chuckSide = machine.chuck === 'right' ? 'right' : 'left';

  return {
    schema: 'tubecam.machine.twin/v1',
    controller: machine.controller || 'starfire',
    axes: {
      X: { min: 0, max: travelX, rapid: machine.rapidX ?? 10000, maxAccel: 8000, maxJerk: 40000 },
      Y: { min: -travelY / 2, max: travelY / 2, rapid: machine.rapidX ?? 10000, maxAccel: 6000, maxJerk: 30000 },
      Z: { min: -10, max: 250, rapid: machine.rapidZ ?? 5000, maxAccel: 5000, maxJerk: 25000 },
      A: { min: -(machine.rotaryLimit || 36000), max: machine.rotaryLimit || 36000, rapid: machine.rapidA ?? 7200, maxAccel: 4000, maxJerk: 20000 },
      B: { min: -bevelLimit, max: bevelLimit, rapid: machine.rapidB ?? 3600, maxAccel: 3000, maxJerk: 15000 },
    },
    head: { radiusMm: headRadius, nozzleLengthMm: 120 },
    frontChuck: { side: chuckSide, keepOutMm: keepOut, jawGripRadiusMm: 140 },
    rearChuck: { enabled: false, keepOutMm: 0 },
    steadyRests: [],
    meshSlots: {
      head: null,
      frontChuck: null,
      rearChuck: null,
      steadyRest: null,
      enclosure: null,
    },
  };
}

/** Checks a 5-axis point against the digital twin envelope (chuck + tilt radius + Y/B limits). */
export function checkTwinClearance({ x = 0, y = 0, b = 0 }, twin, tubeLength = 0) {
  const issues = [];
  const headReach = twin.head.radiusMm * Math.abs(Math.sin(b * RAD));

  if (Math.abs(b) > twin.axes.B.max + 1e-6) {
    issues.push({ code: 'twin-b-limit', text: `B ${b.toFixed(1)} deg exceeds twin limit +/-${twin.axes.B.max} deg.` });
  }
  if (y < twin.axes.Y.min - 1e-6 || y > twin.axes.Y.max + 1e-6) {
    issues.push({ code: 'twin-y-limit', text: `Y ${y.toFixed(1)} mm exceeds twin travel [${twin.axes.Y.min}, ${twin.axes.Y.max}].` });
  }
  if (twin.frontChuck.keepOutMm > 0) {
    const keepOut = twin.frontChuck.keepOutMm;
    if (twin.frontChuck.side === 'left' && x - headReach < keepOut) {
      issues.push({ code: 'twin-front-chuck', text: `Head envelope (X${x.toFixed(1)} - ${headReach.toFixed(1)} mm) enters left chuck keep-out (${keepOut} mm).` });
    }
    if (twin.frontChuck.side === 'right' && tubeLength > 0 && x + headReach > tubeLength - keepOut) {
      issues.push({ code: 'twin-front-chuck', text: `Head envelope enters right chuck keep-out (${keepOut} mm).` });
    }
  }
  for (const rest of twin.steadyRests) {
    if (x + headReach >= rest.xStart && x - headReach <= rest.xEnd) {
      issues.push({ code: 'twin-steady-rest', text: `Head envelope intersects steady rest [${rest.xStart}, ${rest.xEnd}] mm.` });
    }
  }
  return { ok: issues.length === 0, headReachMm: Math.round(headReach * 100) / 100, issues };
}

/** Trapezoidal/triangular servo move time (s) using axis accel limit. */
export function estimateMoveTimeSec(distance, maxSpeedPerMin, maxAccelPerSec2) {
  const d = Math.abs(Number(distance) || 0);
  const v = Math.max(1e-3, (Number(maxSpeedPerMin) || 1000) / 60);
  const a = Math.max(1e-3, Number(maxAccelPerSec2) || 5000);
  if (d <= 0) return 0;
  const accelDist = (v * v) / a;
  if (d >= accelDist) return (2 * v) / a + (d - accelDist) / v;
  return 2 * Math.sqrt(d / a);
}
