/**
 * Cut shapes, as outlines in (s, x).
 *
 * Openings are closed and run anticlockwise seen from outside. With the offset
 * always taken to the left of travel, the waste is on the left and the part on
 * the right, which is the square side of a standard plasma swirl.
 */

import { wrapS } from './profile.mjs';

const RAD = Math.PI / 180;
const FACE_ORDER = ['top', 'back', 'bottom', 'front'];

export const OPENING_TYPES = ['hole', 'slot', 'rect', 'polygon', 'branch'];
export const END_TYPES = ['straight', 'miter', 'saddle', 'none'];

/** Outline in local coordinates: p along the tube, q across it. */
function localOutline(cut) {
  const pts = [];
  const arc = (cp, cq, r, from, to, steps) => {
    for (let i = 0; i <= steps; i++) {
      const t = from + ((to - from) * i) / steps;
      pts.push({ p: cp + r * Math.cos(t), q: cq + r * Math.sin(t) });
    }
  };

  if (cut.type === 'hole' || cut.type === 'branch') {
    const steps = Math.min(160, Math.max(48, Math.ceil(cut.size * Math.PI)));
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * 2 * Math.PI;
      pts.push({ p: (cut.size / 2) * Math.cos(t), q: (cut.size / 2) * Math.sin(t) });
    }
    return pts;
  }

  if (cut.type === 'polygon') {
    const sides = Math.round(cut.sides);
    const reach = cut.size / 2 / Math.cos(Math.PI / sides);
    const corner = i => {
      const t = -Math.PI / 2 + ((i - 0.5) * 2 * Math.PI) / sides;
      return { p: reach * Math.cos(t), q: reach * Math.sin(t) };
    };
    pts.push({ p: 0, q: -cut.size / 2 });
    for (let i = 1; i <= sides; i++) pts.push(corner(i));
    return pts;
  }

  if (!Number.isFinite(cut.length) || !Number.isFinite(cut.width) || cut.length <= 0 || cut.width <= 0) {
    throw new RangeError('invalid-opening');
  }
  const halfL = cut.length / 2;
  const halfW = cut.width / 2;
  const r = cut.type === 'slot'
    ? Math.min(halfL, halfW)
    : Math.min(Math.max(cut.corner ?? 0, 0), halfL, halfW);
  pts.push({ p: 0, q: -halfW });
  if (r < 0.05) {
    pts.push({ p: halfL, q: -halfW }, { p: halfL, q: halfW }, { p: -halfL, q: halfW }, { p: -halfL, q: -halfW });
    return pts;
  }
  const steps = Math.max(6, Math.ceil((r * Math.PI) / 2));
  arc(halfL - r, -halfW + r, r, -90 * RAD, 0, steps);
  arc(halfL - r, halfW - r, r, 0, 90 * RAD, steps);
  arc(-halfL + r, halfW - r, r, 90 * RAD, 180 * RAD, steps);
  arc(-halfL + r, -halfW + r, r, 180 * RAD, 270 * RAD, steps);
  return pts;
}

/** Smallest dimension of the opening, used for kerf and quality checks. */
export function openingMinWidth(cut) {
  return cut.type === 'slot' || cut.type === 'rect' ? Math.min(cut.length, cut.width) : cut.size;
}

function dedupe(points) {
  const out = [];
  for (const pt of points) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(pt.s - last.s, pt.x - last.x) > 1e-4) out.push(pt);
  }
  const first = out[0];
  const last = out[out.length - 1];
  if (out.length > 1 && Math.hypot(first.s - last.s, first.x - last.x) <= 1e-4) out.pop();
  return out;
}

/** Centre of the first copy, as distance around the tube. */
export function openingCentre(profile, cut) {
  if (profile.kind === 'round') return cut.at * RAD * profile.radius;
  return profile.faces[cut.face ?? 'top'] + (cut.offset ?? 0);
}

function copiesAround(profile, cut) {
  const copies = Math.max(1, Math.round(cut.around ?? 1));
  const centre = openingCentre(profile, cut);
  if (profile.kind === 'rect' && copies > 1) {
    const start = FACE_ORDER.indexOf(cut.face ?? 'top');
    const jump = copies === 2 ? 2 : 1;
    return Array.from({ length: Math.min(copies, 4) }, (_, i) =>
      profile.faces[FACE_ORDER[(start + i * jump) % 4]] + (cut.offset ?? 0));
  }
  return Array.from({ length: copies }, (_, i) => centre + (i * profile.perimeter) / copies);
}

/** Every copy of an opening. Throws a RangeError when the shape cannot fit. */
export function openingInstances(profile, cut) {
  const turn = (cut.type === 'hole' || cut.type === 'branch' ? 0 : cut.turn ?? 0) * RAD;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const outline = localOutline(cut).map(({ p, q }) => ({ p: p * cos - q * sin, q: p * sin + q * cos }));
  const reach = Math.max(...outline.map(o => Math.abs(o.q)));
  const curved = profile.kind === 'round';
  const wrap = curved && cut.wrap === true && cut.type !== 'hole' && cut.type !== 'branch';
  const limit = curved && !wrap ? profile.radius * 0.985 : profile.perimeter / 2;
  if (reach > limit) throw new RangeError('wider-than-tube');

  const lean = (cut.angle ?? 90) * RAD;
  const place = ({ p, q }) => {
    const around = curved && !wrap ? profile.radius * Math.asin(q / profile.radius) : q;
    if (cut.type !== 'branch') return { ds: around, dx: p };
    // A tube of diameter `size` meeting this one at `angle` leaves this outline.
    // Note: on rectangular tubes, drop is 0 (assumes a flat face; checks.mjs warns about corner fit).
    const drop = curved ? Math.sqrt(profile.radius ** 2 - q ** 2) - profile.radius : 0;
    return { ds: around, dx: (p + drop * Math.cos(lean)) / Math.sin(lean) };
  };
  const shape = outline.map(place);

  const instances = [];
  const count = Math.max(1, Math.round(cut.count ?? 1));
  for (let i = 0; i < count; i++) {
    for (const centreS of copiesAround(profile, cut)) {
      const centre = { s: wrapS(profile, centreS), x: cut.x + i * (cut.pitch ?? 0) };
      instances.push({
        centre,
        points: dedupe(shape.map(({ ds, dx }) => ({ s: centre.s + ds, x: centre.x + dx }))),
      });
    }
  }
  return instances;
}

/**
 * How far an end cut reaches into the tube at each s, 0 at the longest tip.
 * fit 'outside' follows the outer edge exactly. fit 'inside' cuts back until no
 * part of the wall touches the mating face, which leaves a weld groove outside.
 */
export function endDepth(profile, end) {
  if (end.type === 'straight' || end.type === 'none') return { at: () => 0, max: 0, shift: 0 };

  const turn = (end.turn ?? 0) * RAD;
  const lean = end.angle * RAD;
  const local = (phi, r) => ({
    across: r * Math.sin(phi - turn),
    along: r * Math.cos(phi - turn),
  });

  let raw;
  if (end.type === 'miter') {
    raw = (phi, r) => -Math.tan(lean) * local(phi, r).along;
  } else {
    const header = end.mate / 2;
    raw = (phi, r) => {
      const { across, along } = local(phi, r);
      const gap = header ** 2 - (across - (end.offset ?? 0)) ** 2;
      return (along * Math.cos(lean) + Math.sqrt(Math.max(0, gap))) / Math.sin(lean);
    };
    for (let i = 0; i < 180; i++) {
      const { phi, r } = profile.polar((i / 180) * profile.perimeter);
      if (Math.abs(local(phi, r).across - (end.offset ?? 0)) > header + 1e-6) {
        throw new RangeError('mate-too-narrow');
      }
    }
  }

  const depth = s => {
    const { phi, r } = profile.polar(s);
    if (end.fit !== 'inside') return raw(phi, r);
    const inner = profile.innerRadius(phi);
    let most = -Infinity;
    for (let i = 0; i <= 4; i++) most = Math.max(most, raw(phi, inner + ((r - inner) * i) / 4));
    return most;
  };

  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < 720; i++) {
    const d = depth((i / 720 - 0.5) * profile.perimeter);
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  // shift: where the tip sits relative to the joint centre (the mating tube's axis).
  return { at: s => depth(s) - min, max: max - min, shift: min };
}
