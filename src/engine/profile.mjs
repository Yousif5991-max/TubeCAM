/**
 * Tube cross-sections.
 *
 * X runs along the tube, Y sideways, Z up. `s` is the distance around the
 * outside of the tube in mm: 0 at top centre, positive towards +Y. Every point
 * on the tube is addressed by (s, x), which is also the unrolled flat pattern.
 */

const HALF_PI = Math.PI / 2;
const TAU = Math.PI * 2;

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

function roundProfile({ od, wall }) {
  const radius = od / 2;
  const inner = Math.max(radius - wall, 0.01);
  return {
    kind: 'round',
    width: od,
    height: od,
    wall,
    radius,
    perimeter: TAU * radius,
    maxRadius: radius,
    faces: null,
    area: Math.PI * (radius ** 2 - inner ** 2),
    at(s) {
      const heading = s / radius;
      return { y: radius * Math.sin(heading), z: radius * Math.cos(heading), heading };
    },
    polar: s => ({ phi: s / radius, r: radius }),
    innerRadius: () => inner,
    sAt: phi => phi * radius,
    stations() {
      const count = 144;
      return Array.from({ length: count + 1 }, (_, i) => (i / count - 0.5) * TAU * radius);
    },
  };
}

/** Distance from the centre to a rounded rectangle, along direction phi. */
function rayToRoundedRect(phi, a, b, c) {
  const dy = Math.abs(Math.sin(phi));
  const dz = Math.abs(Math.cos(phi));
  if (dy > 1e-9 && (a / dy) * dz <= b - c) return a / dy;
  if (dz > 1e-9 && (b / dz) * dy <= a - c) return b / dz;
  const cy = a - c;
  const cz = b - c;
  const along = dy * cy + dz * cz;
  return along + Math.sqrt(Math.max(0, along ** 2 - cy ** 2 - cz ** 2 + c ** 2));
}

function rectProfile({ width, height, corner, wall }) {
  const a = width / 2;
  const b = height / 2;
  const c = clamp(corner, 0.5, Math.min(a, b) - 0.01);
  const arc = c * HALF_PI;
  const runs = [
    { len: a - c, y: 0, z: b, h: 0 },
    { len: arc, cy: a - c, cz: b - c, h: 0 },
    { len: 2 * (b - c), y: a, z: b - c, h: HALF_PI },
    { len: arc, cy: a - c, cz: -(b - c), h: HALF_PI },
    { len: 2 * (a - c), y: a - c, z: -b, h: Math.PI },
    { len: arc, cy: -(a - c), cz: -(b - c), h: Math.PI },
    { len: 2 * (b - c), y: -a, z: -(b - c), h: 3 * HALF_PI },
    { len: arc, cy: -(a - c), cz: b - c, h: 3 * HALF_PI },
    { len: a - c, y: -(a - c), z: b, h: TAU },
  ];
  let total = 0;
  for (const run of runs) {
    run.start = total;
    total += run.len;
  }
  const perimeter = total;

  function at(s) {
    const turns = Math.floor(s / perimeter);
    const local = s - turns * perimeter;
    const run = runs.find(r => local <= r.start + r.len) ?? runs[runs.length - 1];
    const d = local - run.start;
    if (run.cy === undefined) {
      return {
        y: run.y + Math.cos(run.h) * d,
        z: run.z - Math.sin(run.h) * d,
        heading: run.h + turns * TAU,
      };
    }
    const heading = run.h + d / c;
    return {
      y: run.cy + c * Math.sin(heading),
      z: run.cz + c * Math.cos(heading),
      heading: heading + turns * TAU,
    };
  }

  function polar(s) {
    const turns = Math.floor(s / perimeter);
    const { y, z } = at(s);
    let phi = Math.atan2(y, z);
    if (phi < 0 || (phi < 1e-9 && s - turns * perimeter > perimeter / 2)) phi += TAU;
    return { phi: phi + turns * TAU, r: Math.hypot(y, z) };
  }

  const side = a - c + arc + (b - c);
  const ai = Math.max(a - wall, 0.01);
  const bi = Math.max(b - wall, 0.01);
  const ci = clamp(c - wall, 0.05, Math.min(ai, bi) - 0.001);
  const roundedArea = (p, q, r) => 4 * p * q - (4 - Math.PI) * r ** 2;

  return {
    kind: 'rect',
    width,
    height,
    wall,
    corner: c,
    perimeter,
    maxRadius: Math.max(...[0, 1, 2, 3, 4].map(i => polar(a - c + (arc * i) / 4).r)),
    faces: { top: 0, back: side, bottom: perimeter / 2, front: -side },
    area: roundedArea(a, b, c) - roundedArea(ai, bi, ci),
    at,
    polar,
    innerRadius: phi => rayToRoundedRect(phi, ai, bi, ci),
    sAt(phi) {
      const turns = Math.floor(phi / TAU);
      const target = phi - turns * TAU;
      let lo = 0;
      let hi = perimeter;
      for (let i = 0; i < 48; i++) {
        const mid = (lo + hi) / 2;
        if (polar(mid).phi < target) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2 + turns * perimeter;
    },
    stations() {
      const list = [];
      for (const run of runs) {
        const parts = run.cy === undefined ? Math.max(1, Math.ceil(run.len / 4)) : 8;
        for (let i = 0; i < parts; i++) list.push(run.start + (run.len * i) / parts);
      }
      const half = perimeter / 2;
      const wrapped = list.map(s => (s > half ? s - perimeter : s));
      return [...wrapped, -half, half].sort((p, q) => p - q);
    },
  };
}

/** Validates tube dimensions at the engine boundary. Throws RangeError on invalid values. */
export function validateTube(tube) {
  if (!tube || typeof tube !== 'object') throw new RangeError('Tube dimensions are missing.');
  if (!Number.isFinite(tube.wall) || tube.wall <= 0) throw new RangeError('Tube wall thickness must be a positive number.');
  if (tube.length !== undefined && (!Number.isFinite(tube.length) || tube.length <= 0)) {
    throw new RangeError('Tube length must be a positive number.');
  }
  if (tube.shape === 'round') {
    if (!Number.isFinite(tube.od) || tube.od <= 0) throw new RangeError('Tube outer diameter must be a positive number.');
    if (tube.wall >= tube.od / 2) throw new RangeError('Tube wall thickness must be less than half the outer diameter.');
    return;
  }
  if (tube.shape === 'square' || tube.shape === 'rect') {
    const height = tube.shape === 'square' ? tube.width : tube.height;
    if (!Number.isFinite(tube.width) || tube.width <= 0 || !Number.isFinite(height) || height <= 0) {
      throw new RangeError('Tube width and height must be positive numbers.');
    }
    if (tube.wall >= Math.min(tube.width, height) / 2) {
      throw new RangeError('Tube wall thickness must be less than half the smallest side.');
    }
    return;
  }
  throw new RangeError(`Unsupported tube shape: ${tube.shape}`);
}

export function createProfile(tube) {
  validateTube(tube);
  if (tube.shape === 'round') return roundProfile(tube);
  const height = tube.shape === 'square' ? tube.width : tube.height;
  return rectProfile({ width: tube.width, height, corner: tube.corner, wall: tube.wall });
}

/** Bring s into [-perimeter/2, perimeter/2). */
export function wrapS(profile, s) {
  const p = profile.perimeter;
  return s - p * Math.floor(s / p + 0.5);
}

const ROW = 6;

/**
 * Lookup table that places (s, x, depth) in space at any stage of unrolling.
 * unroll 0 is the tube, 1 the flat sheet. Bending is scaled down evenly, so the
 * tube opens along its underside with 0 degrees staying on top.
 * Row: y, z, tangent y, tangent z, inner-wall offset along tangent and normal.
 */
export function surfaceTable(profile, unroll = 0, count = 720) {
  const rows = new Float32Array((count + 1) * ROW);
  const step = profile.perimeter / count;
  const middle = count / 2;
  const bend = 1 - unroll;
  const top = profile.at(0);

  const write = (i, y, z, heading) => {
    const s = (i - middle) * step;
    const outer = profile.at(s);
    const { phi } = profile.polar(s);
    const inner = profile.innerRadius(phi);
    const dy = inner * Math.sin(phi) - outer.y;
    const dz = inner * Math.cos(phi) - outer.z;
    const th = Math.cos(outer.heading);
    const nh = Math.sin(outer.heading);
    rows.set([
      y, z,
      Math.cos(heading), -Math.sin(heading),
      dy * th - dz * nh,
      dy * nh + dz * th,
    ], i * ROW);
  };

  if (unroll === 0) {
    for (let i = 0; i <= count; i++) {
      const p = profile.at((i - middle) * step);
      write(i, p.y, p.z, p.heading);
    }
    return { rows, count, step, half: profile.perimeter / 2 };
  }

  for (const dir of [1, -1]) {
    let y = 0;
    let z = top.z * bend;
    let heading = 0;
    write(middle, y, z, 0);
    for (let i = middle + dir; i >= 0 && i <= count; i += dir) {
      const next = profile.at((i - middle) * step).heading * bend;
      const turn = (next - heading) / 2;
      const chord = Math.abs(turn) < 1e-6 ? step : (step * Math.sin(turn)) / turn;
      const mid = heading + turn;
      y += dir * chord * Math.cos(mid);
      z -= dir * chord * Math.sin(mid);
      heading = next;
      write(i, y, z, heading);
    }
  }
  return { rows, count, step, half: profile.perimeter / 2 };
}

/**
 * Point at distance s around the tube, `lift` mm above the outside surface.
 * With inside = true, the matching point on the inner wall.
 */
export function placeOnSurface(table, s, lift = 0, inside = false, out = {}) {
  const { rows, count, step, half } = table;
  const f = clamp((s + half) / step, 0, count);
  const i = Math.min(Math.floor(f), count - 1);
  const t = f - i;
  const p = i * ROW;
  const q = p + ROW;
  const mix = k => rows[p + k] + (rows[q + k] - rows[p + k]) * t;
  const ty = mix(2);
  const tz = mix(3);
  const along = inside ? mix(4) : 0;
  const up = inside ? mix(5) : lift;
  out.y = mix(0) + ty * along - tz * up;
  out.z = mix(1) + tz * along + ty * up;
  out.ny = -tz;
  out.nz = ty;
  return out;
}
