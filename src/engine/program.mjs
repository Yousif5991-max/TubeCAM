/**
 * The 5-axis fiber-laser machine's sequence of moves. The simulation plays these
 * steps and the Starfire post-processor emits G-code directly from them, so what
 * you inspect on screen matches the exported CNC program.
 *
 * Height `h` is measured from the tube surface at the pierce point.
 * `b` is the bevel-head tilt angle (degrees, 0 = vertical perpendicular to tube axis).
 * `y` is lateral centerline offset (mm, 0 = tube center).
 */

export function buildSteps(cuts, machine, process, profile) {
  const { head } = machine;
  const steps = [];
  let time = 0;
  let at = { x: 0, y: 0, a: 0, b: 0, h: head.clearance };
  let level = profile.maxRadius;
  const rapidB = Math.max(machine.rapidB ?? 3600, 1);

  const push = (type, op, to, seconds, extra = {}) => {
    const end = { ...at, ...to };
    steps.push({ type, op, t0: time, t1: time + seconds, from: at, to: end, level, ...extra });
    time += seconds;
    at = end;
  };
  const minutes = (distance, rate) => (Math.abs(distance) / Math.max(rate, 1)) * 60;
  const useExternalProbe = Boolean(head.touchOff && head.sensingMode !== 'internal');

  cuts.forEach((cut, op) => {
    if (cut.error) return;
    const [pierce, ...path] = cut.positions;
    const clear = head.clearance + profile.maxRadius - pierce.r;
    const pierceB = pierce.b ?? 0;
    const pierceY = pierce.y ?? 0;

    // Ensure head is vertical and centered before any rotary unwind or X/A rapid.
    if (Math.abs(at.b) > 1e-4 || Math.abs(at.y) > 1e-4) {
      push('untilt', op, { y: 0, b: 0 }, Math.max(minutes(at.b, rapidB), minutes(at.y, machine.rapidX), 0.05));
    }

    if (cut.unwind) {
      push('unwind', op, { a: pierce.a }, Math.max(minutes(pierce.a - at.a, machine.rapidA), 0.05));
    }

    push('travel', op, { x: pierce.x, a: pierce.a }, Math.max(
      minutes(pierce.x - at.x, machine.rapidX),
      minutes(pierce.a - at.a, machine.rapidA),
      0.05,
    ));
    // Heights are relative to this pierce point from here on.
    at = { ...at, h: at.h + level - pierce.r };
    level = pierce.r;

    if (useExternalProbe) {
      const requiredProbe = Math.ceil((at.h + head.switchTravel + 5) * 10) / 10;
      const probeDistance = Math.max(head.probeDistance, requiredProbe);
      push('probe', op, { h: -head.switchTravel }, minutes(at.h + head.switchTravel, head.probeFeed), { probeDistance, requiredProbe });
    }
    push('lift', op, { h: head.pierceHeight }, minutes(head.pierceHeight - at.h, machine.rapidZ));
    if (Math.abs(pierceB) > 1e-3 || Math.abs(pierceY) > 1e-3) {
      push('tilt', op, { y: pierceY, b: pierceB }, Math.max(minutes(pierceB, rapidB), minutes(pierceY, machine.rapidX), 0.05));
    }
    push('pierce', op, {}, process.pierceDelay, { laser: true });
    push('lower', op, { h: head.cutHeight }, minutes(head.pierceHeight - head.cutHeight, head.plungeFeed), { laser: true });
    for (const p of path) {
      push('cut', op, {
        x: p.x,
        y: p.y ?? 0,
        a: p.a,
        b: p.b ?? 0,
        h: head.cutHeight + p.r - pierce.r,
      }, minutes(p.d, process.feed), { laser: true, d: p.d });
    }
    push('retract', op, { h: clear }, minutes(clear - at.h, machine.rapidZ));
    if (Math.abs(at.b) > 1e-3 || Math.abs(at.y) > 1e-3) {
      push('untilt', op, { y: 0, b: 0 }, Math.max(minutes(at.b, rapidB), minutes(at.y, machine.rapidX), 0.05));
    }
  });

  return { steps, duration: time };
}

/** Machine position at a moment in the program. */
export function sampleSteps(steps, time) {
  if (!steps.length) return null;
  let lo = 0;
  let hi = steps.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (steps[mid].t1 < time) lo = mid + 1;
    else hi = mid;
  }
  const step = steps[lo];
  const span = step.t1 - step.t0;
  const t = span > 0 ? Math.min(1, Math.max(0, (time - step.t0) / span)) : 1;
  const mix = key => (step.from[key] ?? 0) + ((step.to[key] ?? 0) - (step.from[key] ?? 0)) * t;
  return {
    index: lo,
    step,
    t,
    x: mix('x'),
    y: mix('y'),
    a: mix('a'),
    b: mix('b'),
    h: mix('h'),
    level: step.level,
    laser: Boolean(step.laser),
  };
}
