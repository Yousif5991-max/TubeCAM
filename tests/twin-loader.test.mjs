/** Tests for real binary/ASCII STL loading into TubeCAM digital-twin meshSlots. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_STL_BYTES,
  TWIN_SLOTS,
  TWIN_SLOT_MAP,
  createTwinMeshObject,
  parseStlBuffer,
} from '../src/view/twin-loader.mjs';

/** Builds a valid little-endian binary STL box (12 triangles) spanning [0..lx] x [-ly/2..ly/2] x [-lz/2..lz/2]. */
function makeBinaryStlBox(lx = 100, ly = 80, lz = 60) {
  const x0 = 0; const x1 = lx;
  const y0 = -ly / 2; const y1 = ly / 2;
  const z0 = -lz / 2; const z1 = lz / 2;
  const tris = [
    [[x0, y0, z0], [x1, y1, z0], [x1, y0, z0]], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1]], [[x0, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1]], [[x0, y0, z0], [x1, y0, z1], [x0, y0, z1]],
    [[x0, y1, z0], [x1, y1, z1], [x1, y1, z0]], [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1]],
    [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], [[x0, y0, z0], [x0, y1, z1], [x0, y1, z0]],
    [[x1, y0, z0], [x1, y1, z1], [x1, y0, z1]], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1]],
  ];
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const view = new DataView(buf);
  view.setUint32(80, tris.length, true);
  let off = 84;
  for (const [a, b, c] of tris) {
    off += 12; // normal left zero; loader computes normals
    for (const v of [a, b, c]) {
      view.setFloat32(off, v[0], true);
      view.setFloat32(off + 4, v[1], true);
      view.setFloat32(off + 8, v[2], true);
      off += 12;
    }
    off += 2; // attribute byte count
  }
  return buf;
}

test('twin-loader parses binary STL chuck mesh with exact triangles and bounding box', () => {
  assert.deepEqual(TWIN_SLOTS.map(s => s.id), ['frontChuck', 'rearChuck', 'head', 'steadyRest', 'enclosure']);
  assert.equal(TWIN_SLOT_MAP.frontChuck.rotates, true);
  assert.equal(TWIN_SLOT_MAP.head.rotates, false);

  const buf = makeBinaryStlBox(120, 90, 70);
  const parsed = parseStlBuffer(buf);
  assert.equal(parsed.triangles, 12);
  assert.equal(parsed.vertices, 36);
  assert.deepEqual(parsed.size, [120, 90, 70]);

  const mesh = createTwinMeshObject('frontChuck', parsed, '3jaw-160.stl');
  assert.equal(mesh.name, 'twin:frontChuck:3jaw-160.stl');
  assert.equal(mesh.material.transparent, true);
  mesh.geometry.dispose();
  mesh.material.dispose();
});

test('twin-loader rejects empty, tiny, unknown slot, and oversized STL inputs', () => {
  assert.throws(() => parseStlBuffer(new ArrayBuffer(10)), /84-byte/);
  assert.throws(() => parseStlBuffer(new ArrayBuffer(MAX_STL_BYTES + 1)), /safety limit/);
  const parsed = parseStlBuffer(makeBinaryStlBox(10, 10, 10));
  assert.throws(() => createTwinMeshObject('invalidSlot', parsed), /Unknown digital-twin/);
  parsed.geometry.dispose();
});
