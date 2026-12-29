/** Dimensions over the 3D view, drawn the way a workshop drawing would and redone every frame. */

import { bare, degrees } from '../state/format.mjs';
import { html } from './h.mjs';

const RAD = Math.PI / 180;
const f = v => v.toFixed(1);
const line = points => `M${points.map(p => `${f(p.x)} ${f(p.y)}`).join('L')}`;

/** The part of a line that is on screen, or null. */
function clip(a, b, width, height, pad) {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - pad], [dx, width - pad - a.x], [-dy, a.y - pad], [dy, height - pad - a.y]]) {
    if (p === 0 && q < 0) return null;
    if (p < 0) t0 = Math.max(t0, q / p);
    if (p > 0) t1 = Math.min(t1, q / p);
  }
  return t0 < t1 ? [t0, t1].map(t => ({ x: a.x + dx * t, y: a.y + dy * t })) : null;
}

function Arrow({ tip, ux, uy }) {
  const back = { x: tip.x - ux * 9, y: tip.y - uy * 9 };
  return html`<path class="arrow" d=${`${line([tip, { x: back.x - uy * 2.6, y: back.y + ux * 2.6 }, { x: back.x + uy * 2.6, y: back.y - ux * 2.6 }])}Z`} />`;
}

/** Dimension line with arrows. The label stays on screen when the ends do not. */
function Dimension({ a, b, label, view }) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const seen = clip(a, b, view.width, view.height, 20);
  if (length < 14 || !seen) return null;
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  const room = length > label.length * 8 + 26;
  const mid = { x: (seen[0].x + seen[1].x) / 2, y: (seen[0].y + seen[1].y) / 2 };
  // A label too long for its line sits below it.
  const at = room ? mid : { x: mid.x, y: mid.y + 14 };
  return html`<g><path d=${line([a, b])} />
    ${length > 26 && html`<${Arrow} tip=${a} ux=${-ux} uy=${-uy} /><${Arrow} tip=${b} ux=${ux} uy=${uy} />`}
    <text x=${f(at.x)} y=${f(at.y)}>${label}</text></g>`;
}

/** Direction round the tube that sits just outside its lower edge, as seen from the camera. */
function lowerEdge(view) {
  const eye = view.camera.position;
  const facing = Math.atan2(-eye.z, eye.y);
  const drop = phi => view.project(view.world(view.middle, Math.sin(phi) * 100, Math.cos(phi) * 100)).y;
  return drop(facing + 1.95) > drop(facing - 1.95) ? facing + 1.95 : facing - 1.95;
}

function alongTube(view, stops) {
  const { profile } = view.plan;
  const phi = lowerEdge(view);
  const skin = profile.polar(profile.sAt(phi)).r;
  const gap = 9 + profile.maxRadius * 0.22;
  const at = (x, r) => view.project(view.world(x, r * Math.sin(phi), r * Math.cos(phi)));
  const parts = [...new Set(stops.flatMap(s => [s.from, s.to]))]
    .map(x => html`<path class="thin" d=${line([at(x, skin + 1.5), at(x, skin + gap + 4)])} />`);
  return [...parts, ...stops.map(s => html`<${Dimension} view=${view} label=${s.label} a=${at(s.from, skin + gap)} b=${at(s.to, skin + gap)} />`)];
}

function sectionSize(view, units) {
  const { profile, ends, job } = view.plan;
  const out = job.tube.length + 9 + profile.maxRadius * 0.22;
  const at = (x, y, z) => view.project(view.world(x, y, z));
  const measure = (p, q, label) => {
    const start = ({ y, z }) => ends.right.at(profile.sAt(Math.atan2(y, z)));
    return [
      ...[p, q].map(c => html`<path class="thin" d=${line([at(start(c) + 1.5, c.y, c.z), at(out + 4, c.y, c.z)])} />`),
      html`<${Dimension} view=${view} label=${label} a=${at(out, p.y, p.z)} b=${at(out, q.y, q.z)} />`,
    ];
  };
  const y = profile.width / 2;
  const z = profile.height / 2;
  if (profile.kind === 'round') return measure({ y: 0, z }, { y: 0, z: -z }, `\u00d8${bare(profile.width, units)}`);
  return [
    ...measure({ y: -y, z }, { y: -y, z: -z }, bare(profile.height, units)),
    ...measure({ y: -y, z }, { y, z }, bare(profile.width, units)),
  ];
}

/** Protractor in the plane of the miter, from square to the cut. */
function miterAngle(view, side) {
  const { profile, job, ends } = view.plan;
  const end = job[side];
  const inward = side === 'left' ? 1 : -1;
  const x = side === 'left' ? 0 : job.tube.length;
  const dir = { y: Math.sin(end.turn * RAD), z: Math.cos(end.turn * RAD) };
  let near = -Infinity;
  let far = Infinity;
  for (let i = 0; i < 90; i++) {
    const p = profile.at((i / 90) * profile.perimeter);
    const along = p.y * dir.y + p.z * dir.z;
    near = Math.max(near, along);
    far = Math.min(far, along);
  }
  const across = near - far;
  const point = (turned, r) => {
    const down = near - r * Math.cos(turned);
    return view.project(view.world(x + inward * r * Math.sin(turned), down * dir.y, down * dir.z));
  };
  const lean = end.angle * RAD;
  const reach = across * 0.72;
  const arc = Array.from({ length: 25 }, (_, i) => point((lean * i) / 24, reach));
  const low = view.project(view.world(x + inward * ends[side].depth.max, far * dir.y, far * dir.z));
  const text = point(lean / 2, across * (end.angle < 24 ? 1.12 : 0.44));
  return html`<g>
    <path class="dash" d=${line([point(0, 0), point(0, across * 1.12)])} />
    <path class="thin" d=${line([point(0, 0), low])} />
    ${end.angle > 0 && html`<path d=${line(arc)} />`}
    <text class="big" x=${f(text.x)} y=${f(text.y)}>${degrees(end.angle)}</text>
  </g>`;
}

function saddleLabel(view, side, units) {
  const outline = view.mateOutline();
  if (!outline) return null;
  const end = view.plan.job[side];
  const lines = outline.map(points => points.map(p => view.project(p)));
  const [ring] = [lines[0], lines[1]].sort((a, b) => a[0].y - b[0].y);
  const mean = key => ring.reduce((sum, p) => sum + p[key], 0) / ring.length;
  const x = Math.min(view.width - 74, Math.max(74, mean('x')));
  const y = Math.min(view.height - 84, Math.max(80, mean('y')));
  return html`<g>${lines.map(points => html`<path class="phantom" d=${line(points)} />`)}
    <text x=${f(x)} y=${f(y)}>\u00d8${bare(end.mate, units)} at ${degrees(end.angle)}</text>
    <text class="side" x=${f(x)} y=${f(y + 15)}>mating tube</text></g>`;
}

/** Centre lines through each copy of an opening. */
function centreMarks(view, source) {
  return view.plan.cuts.filter(c => c.source === source && !c.error && view.faces(c.centre.s, c.centre.x)).map(cut => {
    const { s, x } = cut.centre;
    const ds = Math.max(...cut.contour.map(p => Math.abs(p.s - s))) + 5;
    const dx = Math.max(...cut.contour.map(p => Math.abs(p.x - x))) + 5;
    const at = (a, b) => view.project(view.onSurface(s + a, x + b, 0.4));
    const arc = Array.from({ length: 9 }, (_, i) => at(ds * (i / 4 - 1), 0));
    return html`<g class="centre"><path d=${line([at(0, -dx), at(0, dx)])} /><path d=${line(arc)} /></g>`;
  });
}

function orderTags(view) {
  if (view.height < 210) return null;
  return view.plan.cuts.filter(c => !c.error).map(cut => {
    const { s, x } = cut.path[0];
    if (!view.faces(s, x)) return null;
    const p = view.project(view.onSurface(s, x, 1));
    if (p.y < 64 || p.y > view.height - 46) return null;
    const wide = cut.order > 9 ? 22 : 17;
    return html`<g class="tag" transform=${`translate(${f(p.x)} ${f(p.y - 21)})`}>
      <path d="M0 6V20" /><rect x=${-wide / 2} y="-8.5" width=${wide} height="17" rx="3" /><text y="0.5">${cut.order}</text></g>`;
  });
}

const STEPS = { mm: [5, 10, 20, 50, 100, 200, 500, 1000], in: [0.25, 0.5, 1, 2, 5, 10, 20, 50].map(v => v * 25.4) };

/** Millimetres along the bottom and degrees, or faces, up the side. */
function flatRulers(view, units) {
  const { profile, job } = view.plan;
  const { length } = job.tube;
  const half = profile.perimeter / 2;
  const at = (s, x) => view.project(view.onSurface(s, x));
  const scale = Math.abs(at(-half, length).x - at(-half, 0).x) / length;
  const step = STEPS[units].find(v => v * scale > 44) ?? STEPS[units].at(-1);
  const along = Array.from({ length: Math.floor(length / step + 1e-6) + 1 }, (_, i) => i * step);
  const round = profile.kind === 'round';
  const up = round
    ? [-180, -135, -90, -45, 0, 45, 90, 135, 180].map(d => ({ s: d * RAD * profile.radius, label: d % 90 === 0 ? degrees((d + 360) % 360) : null }))
    : [['Front', 'front'], ['Top', 'top'], ['Back', 'back']].map(([label, key]) => ({ s: profile.faces[key], label }));
  return [
    ...along.map(x => {
      const p = at(-half + 0.001, x);
      return html`<g><path d=${line([{ x: p.x, y: p.y + 3 }, { x: p.x, y: p.y + 9 }])} /><text class="side" x=${f(p.x)} y=${f(p.y + 18)}>${bare(x, units)}</text></g>`;
    }),
    ...up.map(({ s, label }) => {
      const p = at(Math.max(-half + 0.001, Math.min(half - 0.001, s)), 0);
      const turned = round ? null : `rotate(-90 ${f(p.x - 12)} ${f(p.y)})`;
      return html`<g><path d=${line([{ x: p.x - 3, y: p.y }, { x: p.x - (label ? 8 : 6), y: p.y }])} />
        ${label && html`<text class="side" transform=${turned} text-anchor=${round ? 'end' : 'middle'} style=${round ? 'text-anchor: end' : null} x=${f(p.x - (round ? 10 : 12))} y=${f(p.y)}>${label}</text>`}</g>`;
    }),
  ];
}

/** What to show for one marked cut. */
function cutNotes(view, source, units) {
  const { job, cuts } = view.plan;
  if (cuts.some(c => c.source === source && c.error)) return null;
  if (source === 'left' || source === 'right') {
    if (job[source].type === 'miter') return miterAngle(view, source);
    return job[source].type === 'saddle' ? saddleLabel(view, source, units) : null;
  }
  const opening = job.openings.find(o => o.id === source);
  if (!opening) return null;
  const stops = [{ from: 0, to: opening.x, label: bare(opening.x, units) }];
  if (opening.count > 1) stops.push({ from: opening.x, to: opening.x + opening.pitch, label: bare(opening.pitch, units) });
  return [...centreMarks(view, source), ...alongTube(view, stops)];
}

export function stageNotes(view, { tab, editing, machine, proposal, proposed }) {
  if (!view.plan || !view.width || (view.unroll > 0 && view.unroll < 1) || tab === 'simulate') return null;
  const { units } = machine;
  if (view.unroll === 1) return flatRulers(view, units);
  if (tab === 'gcode') return orderTags(view);
  const { length } = view.plan.job.tube;
  const whole = () => [...alongTube(view, [{ from: 0, to: length, label: bare(length, units) }]), ...sectionSize(view, units)];
  if (tab === 'tube') return whole();
  if (tab === 'cuts') return editing ? cutNotes(view, editing, units) : orderTags(view);
  if (!proposal) return null;
  // Several openings at once would only pile dimensions on top of each other.
  const ends = proposed.filter(s => s === 'left' || s === 'right');
  if (proposed.length === 1) return cutNotes(view, proposed[0], units);
  return ends.length ? ends.map(s => cutNotes(view, s, units)) : proposed.length ? null : whole();
}
