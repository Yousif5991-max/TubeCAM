import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createProfile, surfaceTable, placeOnSurface } from '../src/engine/profile.mjs';
import { endDepth, openingInstances } from '../src/engine/shapes.mjs';
import { buildTubeMesh, buildSlugMesh } from '../src/engine/mesh.mjs';
import { createPlan, programFor } from '../src/engine/plan.mjs';
import { defaultJob, defaultMachine, newEnd, newOpening } from '../src/engine/defaults.mjs';

const RAD = Math.PI / 180;
const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} expected ${b}, got ${a}`);
const round = createProfile({ shape: 'round', od: 60, wall: 3 });
const rect = createProfile({ shape: 'rect', width: 60, height: 40, corner: 6, wall: 3 });
const job = changes => ({ ...defaultJob(), left: newEnd(), right: newEnd(), openings: [], ...changes });

test('cross-sections close and start at the top', () => {
  for (const p of [round, rect]) {
    const a = p.at(-p.perimeter / 2);
    const b = p.at(p.perimeter / 2);
    near(a.y, b.y, 1e-6);
    near(a.z, b.z, 1e-6);
    near(p.at(0).z, p.height / 2, 1e-9);
    near(p.sAt(p.polar(33).phi), 33, 1e-6, 'sAt inverts polar');
  }
  near(rect.perimeter, 2 * (48 + 28) + 2 * Math.PI * 6, 1e-9, 'rounded rectangle perimeter');
});

test('unrolling keeps distances and ends flat', () => {
  for (const p of [round, rect]) {
    const flat = surfaceTable(p, 1);
    for (const s of [-60, -10, 0, 25, 70]) {
      const pt = placeOnSurface(flat, s);
      near(pt.y, s, 1e-3, 'flat y is distance around');
      near(pt.z, 0, 1e-3);
    }
    const tube = surfaceTable(p, 0);
    const at = placeOnSurface(tube, 21);
    near(at.y, p.at(21).y, 2e-2);
    near(at.z, p.at(21).z, 2e-2);
  }
});

test('a miter lies on a plane at the requested angle, on round and rectangular tube', () => {
  for (const p of [round, rect]) {
    for (const angle of [22.5, 45, 60]) {
      const depth = endDepth(p, { ...newEnd('miter'), angle, turn: 0 });
      near(depth.max, p.height * Math.tan(angle * RAD), 2e-2, `${angle} deg depth`);
      for (let s = -p.perimeter / 2; s < p.perimeter / 2; s += 3.7) {
        near(depth.at(s), Math.tan(angle * RAD) * (p.height / 2 - p.at(s).z), 1e-2);
      }
    }
  }
});

const headerDistance = (x, y, z, angle, offset) => {
  const c = Math.cos(angle * RAD);
  const s = Math.sin(angle * RAD);
  return Math.hypot(x * s - z * c, y - offset);
};

test('a saddle follows the mating tube', () => {
  const end = { ...newEnd('saddle'), mate: 76, angle: 60, offset: 4 };
  const depth = endDepth(round, end);
  const raw = s => {
    const { y, z } = round.at(s);
    return (z * Math.cos(60 * RAD) + Math.sqrt(38 ** 2 - (y - 4) ** 2)) / Math.sin(60 * RAD);
  };
  const shift = raw(0) - depth.at(0);
  for (let s = -90; s < 90; s += 2.3) {
    const { y, z } = round.at(s);
    near(headerDistance(depth.at(s) + shift, y, z, 60, 4), 38, 1e-6, 'distance to mating tube axis');
  }
});

test('inside fit never cuts into the mating tube', () => {
  const end = { ...newEnd('saddle'), mate: 70, angle: 90, fit: 'inside' };
  const depth = endDepth(round, end);
  let lowest = Infinity;
  const gaps = [];
  for (let s = -94; s < 94; s += 1.7) {
    const { phi } = round.polar(s);
    for (const r of [27, 28.5, 30]) gaps.push([depth.at(s), r * Math.sin(phi), r * Math.cos(phi)]);
    lowest = Math.min(lowest, Math.sqrt(35 ** 2 - (27 * Math.sin(phi)) ** 2));
  }
  for (const [x, y] of gaps) assert.ok(Math.hypot(x + lowest, y) >= 35 - 1e-3);
});

test('round holes fit a straight pin and branch holes fit a leaning tube', () => {
  const [hole] = openingInstances(round, { ...newOpening('hole', 100), size: 20, at: 35 });
  for (const { s, x } of hole.points) {
    const { y, z } = round.at(s);
    const across = y * Math.cos(35 * RAD) - z * Math.sin(35 * RAD);
    near(Math.hypot(across, x - 100), 10, 1e-6, 'hole radius');
  }
  const [branch] = openingInstances(round, { ...newOpening('branch', 100), size: 34, angle: 55 });
  for (const { s, x } of branch.points) {
    const { y, z } = round.at(s);
    near(headerDistance(x - 100, y, z - 30, 55, 0), 17, 1e-6, 'branch radius');
  }
  assert.throws(() => openingInstances(round, { ...newOpening('hole', 100), size: 61 }), /wider-than-tube/);
});

const area = part => {
  let sum = 0;
  for (let i = 0; i < part.index.length; i += 3) {
    const [a, b, c] = [part.index[i], part.index[i + 1], part.index[i + 2]];
    sum += Math.abs((part.s[b] - part.s[a]) * (part.x[c] - part.x[a]) - (part.s[c] - part.s[a]) * (part.x[b] - part.x[a])) / 2;
  }
  return sum;
};
const loopArea = pts => Math.abs(pts.reduce((sum, p, i) => {
  const q = pts[(i + 1) % pts.length];
  return sum + p.s * q.x - q.s * p.x;
}, 0)) / 2;

test('the mesh removes exactly the openings, including across the seam', () => {
  for (const p of [round, rect]) {
    const holes = [
      ...openingInstances(p, { ...newOpening('hole', 60), size: 18, at: 180, face: 'bottom' }),
      ...openingInstances(p, { ...newOpening('rect', 130), length: 40, width: 20, corner: 3, turn: 25, at: 40 }),
      ...openingInstances(p, { ...newOpening('polygon', 180), size: 20, at: 90, face: 'back' }),
    ].map(h => h.points);
    const mesh = buildTubeMesh(p, () => 0, () => 220, holes);
    const removed = holes.reduce((sum, h) => sum + loopArea(h), 0);
    near(area(mesh.outer), p.perimeter * 220 - removed, 0.5, `${p.kind} metal area`);
    near(area(buildSlugMesh(p, holes[0]).outer), loopArea(holes[0]), 0.05, 'slug area');
  }
});

test('the torch path sits half a kerf into the waste', () => {
  const machine = { ...defaultMachine(), overcut: 0 };
  const plan = createPlan(job({ openings: [{ ...newOpening('hole', 170), size: 20 }], process: { kerf: 2 } }), machine);
  const cut = plan.cuts.find(c => c.type === 'hole');
  for (const { s, x } of cut.path.slice(1)) {
    const near2 = Math.min(...cut.contour.map(p => Math.hypot(p.s - s, p.x - x)));
    near(near2, 1, 0.03, 'offset');
    assert.ok(Math.hypot(s, x - 170) < 10, 'inside the hole');
  }
  const left = plan.cuts.find(c => c.source === 'left');
  const right = plan.cuts.find(c => c.source === 'right');
  near(left.path[5].x, -1, 1e-6, 'left end offset');
  near(right.path[5].x, plan.job.tube.length + 1, 1e-6, 'right end offset');
});

function readMoves(program, radius, word) {
  const pos = { X: 0, [word]: 0, Z: 0 };
  const moves = [];
  let mode = 'G94';
  for (const { text } of program.lines) {
    if (text.startsWith('(')) continue;
    if (/\bG9[34]\b/.test(text)) mode = text.match(/\bG9[34]\b/)[0];
    const from = { ...pos };
    if (/^G[01]\b/.test(text)) {
      for (const [, k, v] of text.matchAll(/([XYZABC])(-?[\d.]+)/g)) pos[k] = Number(v);
      const f = text.match(/F([\d.]+)/);
      moves.push({
        text, mode, rapid: text.startsWith('G0'), f: f ? Number(f[1]) : null,
        d: Math.hypot(pos.X - from.X, (pos[word] - from[word]) * RAD * radius), from, to: { ...pos },
      });
    }
  }
  return moves;
}

test('inverse-time feed keeps the laser speed constant over the metal', () => {
  const m = { ...defaultMachine(), starfire: { ...defaultMachine().starfire, feedMode: 'G93' } };
  const plan = createPlan(defaultJob(), m);
  const moves = readMoves(programFor(plan), plan.profile.radius, 'A').filter(mv => mv.mode === 'G93');
  assert.ok(moves.length > 100);
  for (const mv of moves) {
    assert.ok(mv.f, `F word on ${mv.text}`);
    if (mv.d > 0.5) near(mv.f * mv.d, plan.process.feed, plan.process.feed * 0.01, mv.text);
  }
});

test('height follows a rectangular tube as it turns', () => {
  const m = { ...defaultMachine(), starfire: { ...defaultMachine().starfire, feedMode: 'G93' } };
  const plan = createPlan(job({ tube: { ...defaultJob().tube, shape: 'rect', width: 60, height: 40, corner: 6 } }), m);
  const heights = readMoves(programFor(plan), 30, 'A').filter(mv => mv.mode === 'G93').map(mv => mv.to.Z);
  near(Math.min(...heights), m.head.cutHeight, 0.01, 'cut height on the top flat');
  near(Math.max(...heights), m.head.cutHeight + plan.profile.maxRadius - 20, 0.05, 'highest at the corner');
  const clear = plan.steps.filter(s => s.type === 'retract').map(s => s.to.h);
  assert.ok(Math.min(...clear) > plan.profile.maxRadius - 20 + 10, 'retract clears the corners');
});

test('Starfire emits 5-axis fiber-laser EIA dialect in mm and inches', () => {
  const text = changes => programFor(createPlan(defaultJob(), { ...defaultMachine(), ...changes })).lines.map(l => l.text);
  const mm = text({});
  assert.ok(mm.includes('G21 G90 G17 G40 G94'));
  assert.ok(mm.includes('M07') && mm.includes('M08'));
  assert.ok(mm.includes('G0 Y0.000 B0.000'));
  assert.ok(text({ units: 'in' }).includes('G20 G90 G17 G40 G94'));
  assert.ok(text({ head: { ...defaultMachine().head, touchOff: true, sensingMode: 'capacitive' } }).some(l => l.startsWith('G38.2 Z')));
  for (const line of mm) assert.match(line, /^[\x20-\x7e]+$/);
});

test('problems are reported, not cut', () => {
  const bad = createPlan(job({
    right: { ...newEnd('saddle'), mate: 40 },
    openings: [{ ...newOpening('hole', 100), size: 90 }, { ...newOpening('hole', 1), size: 12 }],
  }), defaultMachine());
  const text = bad.checks.map(c => `${c.level}: ${c.text}`).join('\n');
  assert.match(text, /error: The mating tube is narrower/);
  assert.match(text, /error: This opening is wider than the tube/);
  assert.match(text, /error: Runs into the left end cut/);
  assert.equal(bad.stats.pierces, 2);
});
