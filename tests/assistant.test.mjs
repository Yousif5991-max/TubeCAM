import { test } from 'node:test';
import assert from 'node:assert/strict';

import { readRequest } from '../src/assistant/reader.mjs';
import { applyOps } from '../src/assistant/ops.mjs';
import { defaultJob } from '../src/engine/defaults.mjs';

const job = { ...defaultJob(), tube: { ...defaultJob().tube, length: 400 } };
const [slot, holes] = job.openings;
const read = (text, units) => readRequest(text, job, units);

/** Request, the operations it means, in the order they should come out. */
const CASES = [
  ['cut both ends at 30 degrees', [['end', 'left', { type: 'miter', angle: 30 }], ['end', 'right', { type: 'miter', angle: 30 }]]],
  ['45\u00b0 miter on the left', [['end', 'left', { type: 'miter', angle: 45 }]]],
  ['left end 22.5, right end square', [['end', 'left', { type: 'miter', angle: 22.5 }], ['end', 'right', { type: 'straight' }]]],
  ['cut at 37 degrees', [['end', 'right', { type: 'miter', angle: 37 }]]],
  ['mitre the right end 45 with the long side at the bottom', [['end', 'right', { type: 'miter', angle: 45, turn: 180 }]]],
  ['saddle the right end onto a 76.1 tube at 60 degrees', [['end', 'right', { type: 'saddle', mate: 76.1, angle: 60 }]]],
  ['remove the miter on the left', [['end', 'left', { type: 'straight' }]]],
  ['add 4 holes 12 mm every 40 starting at 60', [['add', 'hole', { count: 4, size: 12, pitch: 40, x: 60 }]]],
  ['4x12 holes, 40 apart, from 60', [['add', 'hole', { count: 4, size: 12, pitch: 40, x: 60 }]]],
  ['a 20 mm hole in the middle', [['add', 'hole', { size: 20, x: 200 }]]],
  ['hole 12 at 100 on the bottom', [['add', 'hole', { size: 12, x: 100, at: 180 }]]],
  ['\u00d816 hole 50 from the right end', [['add', 'hole', { size: 16, x: 350 }]]],
  ['holes 10 mm at 50, 100 and 150', [['add', 'hole', { size: 10, x: 50, count: 3, pitch: 50 }]]],
  ['10 mm holes at 50, 90 and 300', [['add', 'hole', { size: 10, x: 50 }], ['add', 'hole', { size: 10, x: 90 }], ['add', 'hole', { size: 10, x: 300 }]]],
  ['six 8 mm holes around the tube at 120', [['add', 'hole', { around: 6, size: 8, x: 120 }]]],
  ['10 mm hole 30 from each end', [['add', 'hole', { size: 10, x: 30, count: 2, pitch: 340 }]]],
  ['12 mm hole through both sides at 80', [['add', 'hole', { size: 12, x: 80, around: 2 }]]],
  ['a slot 60 x 16 at 120', [['add', 'slot', { length: 60, width: 16, x: 120 }]]],
  ['2 slots 40 long 12 wide, every 100 from 100', [['add', 'slot', { count: 2, length: 40, width: 12, pitch: 100, x: 100 }]]],
  ['rectangular window 80x40 with 5 mm corners at 200', [['add', 'rect', { length: 80, width: 40, corner: 5, x: 200 }]]],
  ['square hole 25 at 90', [['add', 'rect', { length: 25, width: 25, x: 90 }]]],
  ['hexagon 24 at 150 at 90 degrees', [['add', 'polygon', { sides: 6, size: 24, x: 150, at: 90 }]]],
  ['branch hole for 33.7 tube at 45 degrees at 200', [['add', 'branch', { size: 33.7, angle: 45, x: 200 }]]],
  ['make the holes 16 mm', [['change', holes.id, { size: 16 }]]],
  ['move the slot to 120', [['change', slot.id, { x: 120 }]]],
  ['remove the holes', [['remove', holes.id]]],
  ['delete all openings', [['remove', slot.id], ['remove', holes.id]]],
  ['round tube 60.3 x 3.2, 500 long, stainless', [['tube', { shape: 'round', od: 60.3, wall: 3.2 }], ['tube', { material: 'stainless' }]], { length: 500 }],
  ['50x50x3 square tube, 800 mm long', [['tube', { shape: 'square', width: 50, wall: 3, length: 800 }]]],
  ['make it 100 longer', [['tube', { length: 500 }]]],
  ['60x40x3 box section', [['tube', { shape: 'rect', width: 60, height: 40, wall: 3 }]]],
  ['kerf 1.2, feed 3000', [['process', { kerf: 1.2 }], ['process', { feed: 3000 }]]],
];

for (const [text, expected] of CASES) {
  test(`reads: ${text}`, () => {
    const { ops, missed } = read(text);
    assert.deepEqual(missed, [], 'nothing left over');
    const found = ops.map(o => [o.op, o.type ?? o.target, o.set].filter(v => v !== undefined));
    assert.equal(found.length, expected.length, JSON.stringify(ops));
    expected.forEach((want, i) => {
      const set = want[want.length - 1];
      want.slice(0, -1).forEach((v, k) => assert.equal(found[i][k], v));
      if (typeof set !== 'object') return assert.equal(found[i][want.length - 1], set);
      for (const [key, value] of Object.entries(set)) {
        assert.ok(Math.abs(ops[i].set[key] - value) < 1e-6 || ops[i].set[key] === value, `${key}: ${JSON.stringify(ops[i].set)}`);
      }
    });
  });
}

test('inches, fractions and nominal pipe sizes', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);
  near(read('a 1/2 in hole at 4 1/2 in').ops[0].set.size, 12.7);
  near(read('a 1/2 in hole at 4 1/2 in').ops[0].set.x, 114.3);
  near(read('hole 0.5 at 6', 'in').ops[0].set.x, 152.4);
  near(read('2 inch pipe').ops[0].set.od, 60.3);
  near(read('2x2x1/8" square tube').ops[0].set.wall, 3.175);
});

test('says what it did not understand', () => {
  assert.deepEqual(read('a 20 mm hole at 100 with a countersink').missed, ['countersink']);
  const odd = read('make it look like a dragon');
  assert.equal(odd.ops.length, 0);
  assert.ok(odd.missed.length > 0);
});

test('operations are held inside the limits and unknown fields are dropped', () => {
  const { job: next, changes, sources } = applyOps(job, [
    { op: 'end', target: 'left', set: { type: 'miter', angle: 500, colour: 'red' } },
    { op: 'add', type: 'hole', set: { size: 12, x: 9999, count: 2.4 } },
    { op: 'add', type: 'explosion', set: {} },
    { op: 'change', target: 'nothing', set: { size: 3 } },
    { op: 'tube', set: { wall: 400, length: NaN } },
  ]);
  assert.equal(next.left.angle, 75);
  assert.ok(!('colour' in next.left));
  const added = next.openings.at(-1);
  assert.deepEqual([added.x, added.count], [400, 2]);
  assert.equal(next.openings.length, job.openings.length + 1);
  assert.ok(next.tube.wall < next.tube.od / 2);
  assert.equal(next.tube.length, 400);
  assert.deepEqual(sources, ['left', added.id]);
  assert.equal(changes.length, 3);
});

test('asking for what is already there changes nothing', () => {
  for (const text of ['cut both ends at 30 degrees', 'make the holes 18', 'feed 3000', '60 x 40 x 3 tube, 500 long, stainless']) {
    const { ops } = read(text);
    const once = applyOps(job, ops);
    assert.ok(once.changes.length, text);
    assert.deepEqual(applyOps(once.job, ops).changes, [], text);
  }
});
