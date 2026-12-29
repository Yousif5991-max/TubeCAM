/**
 * Offline STL loader for real CAD machine digital-twin meshes.
 *
 * Uses Three.js `STLLoader` (already bundled; zero extra dependencies) to
 * load binary or ASCII `.stl` meshes into `digital-twin.mjs` `meshSlots`
 * (`frontChuck`, `rearChuck`, `head`, `steadyRest`, `enclosure`).
 */

import { Mesh, MeshStandardMaterial } from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

export const MAX_STL_BYTES = 25 * 1024 * 1024;

export const TWIN_SLOTS = [
  { id: 'frontChuck', label: 'Front Chuck / Jaws', rotates: true, color: 0x64748b, opacity: 0.48 },
  { id: 'rearChuck', label: 'Rear Chuck', rotates: true, color: 0x475569, opacity: 0.42 },
  { id: 'head', label: 'Laser Head / Nozzle', rotates: false, color: 0xd97706, opacity: 0.45 },
  { id: 'steadyRest', label: 'Steady Rest', rotates: false, color: 0x0f766e, opacity: 0.36 },
  { id: 'enclosure', label: 'Enclosure / Guard', rotates: false, color: 0x334155, opacity: 0.14 },
];

export const TWIN_SLOT_MAP = Object.fromEntries(TWIN_SLOTS.map(s => [s.id, s]));

const round1 = v => Math.round(v * 10) / 10;

/** Parses a binary or ASCII STL buffer and returns geometry + exact bounding box stats. */
export function parseStlBuffer(input) {
  const buf = input instanceof ArrayBuffer
    ? input
    : (input?.buffer instanceof ArrayBuffer
      ? input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength)
      : null);
  if (!buf || buf.byteLength < 84) {
    throw new Error('Invalid STL file: buffer is empty or smaller than an 84-byte STL header.');
  }
  if (buf.byteLength > MAX_STL_BYTES) {
    throw new Error(`STL file exceeds ${Math.round(MAX_STL_BYTES / (1024 * 1024))} MB mobile safety limit.`);
  }

  const loader = new STLLoader();
  const geometry = loader.parse(buf);
  const pos = geometry.getAttribute('position');
  if (!pos || pos.count < 3) {
    geometry.dispose();
    throw new Error('Invalid STL file: contains no triangles.');
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const min = [round1(box.min.x), round1(box.min.y), round1(box.min.z)];
  const max = [round1(box.max.x), round1(box.max.y), round1(box.max.z)];
  const size = [round1(box.max.x - box.min.x), round1(box.max.y - box.min.y), round1(box.max.z - box.min.z)];
  const triangles = Math.floor(pos.count / 3);

  return { geometry, triangles, vertices: pos.count, min, max, size };
}

/** Wraps parsed STL geometry in a translucent CAD mesh styled for the given twin slot. */
export function createTwinMeshObject(slot, parsed, name = slot) {
  const spec = TWIN_SLOT_MAP[slot];
  if (!spec) throw new Error(`Unknown digital-twin mesh slot: ${slot}`);
  const material = new MeshStandardMaterial({
    color: spec.color,
    metalness: 0.45,
    roughness: 0.45,
    transparent: true,
    opacity: spec.opacity,
    depthWrite: false,
  });
  const mesh = new Mesh(parsed.geometry, material);
  mesh.name = `twin:${slot}:${name}`;
  mesh.renderOrder = slot === 'enclosure' ? 0 : 2;
  return mesh;
}
