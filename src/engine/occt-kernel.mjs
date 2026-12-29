/**
 * Real OpenCascade (OCCT) B-rep kernel adapter via `occt-import-js` (WASM, ~7.3 MB).
 *
 * Works offline in Node.js, Desktop (Tauri/Electron), and browsers/WebView when
 * `occt-import-js.wasm` is hosted beside the app (`./occt/`). Never bloated into
 * the single-file inline `dist/index.html` bundle.
 */

import { newEnd, newId, newOpening } from './defaults.mjs';
import { clamp, fitTube, tubeLimit } from './limits.mjs';

let cachedOcct = null;

/** Lazily initializes OpenCascade WASM. Returns null if unavailable in this runtime. */
export async function loadOcctKernel(options = {}) {
  if (cachedOcct) return cachedOcct;
  if (options.instance) {
    cachedOcct = options.instance;
    return cachedOcct;
  }
  try {
    // Dynamic runtime import so esbuild does not inline the 7.3 MB WASM into dist/index.html.
    const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
    let initFn;
    if (isNode) {
      const mod = await import('occt-import-js');
      initFn = mod.default ?? mod;
      cachedOcct = await initFn();
    } else if (typeof globalThis.occtimportjs === 'function') {
      cachedOcct = await globalThis.occtimportjs({
        locateFile: name => options.wasmBaseUrl ? `${options.wasmBaseUrl}/${name}` : `./occt/${name}`,
      });
    } else {
      return null;
    }
    return cachedOcct;
  } catch {
    return null;
  }
}

/** Computes axis-aligned bounds and principal tube axis from a flat Float32/number XYZ array. */
function analyzeVertices(positions) {
  const n = Math.floor(positions.length / 3);
  if (n < 3) return null;
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let sumX = 0, sumY = 0, sumZ = 0;

  for (let i = 0; i < n; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    sumX += x; sumY += y; sumZ += z;
  }

  const spans = [
    { axis: 0, min: minX, max: maxX, len: maxX - minX, center: sumX / n },
    { axis: 1, min: minY, max: maxY, len: maxY - minY, center: sumY / n },
    { axis: 2, min: minZ, max: maxZ, len: maxZ - minZ, center: sumZ / n },
  ].sort((a, b) => b.len - a.len);

  const lengthAxis = spans[0];
  const crossA = spans[1];
  const crossB = spans[2];

  // Radial distribution around the cross-section center estimates round vs rect + wall thickness.
  const cA = (crossA.min + crossA.max) / 2;
  const cB = (crossB.min + crossB.max) / 2;
  const radii = [];
  for (let i = 0; i < n; i++) {
    const va = positions[i * 3 + crossA.axis] - cA;
    const vb = positions[i * 3 + crossB.axis] - cB;
    radii.push(Math.hypot(va, vb));
  }
  radii.sort((a, b) => a - b);
  const outerR = radii[Math.floor(radii.length * 0.98)] ?? 0;
  const innerR = radii[Math.floor(radii.length * 0.05)] ?? 0;
  const meanR = radii.reduce((s, v) => s + v, 0) / radii.length;
  const stdR = Math.sqrt(radii.reduce((s, v) => s + (v - meanR) ** 2, 0) / radii.length);

  // Round tube vertices cluster tightly on two rings (outerR, innerR); square/rect spread out.
  const aspect = crossB.len > 0.1 ? crossA.len / crossB.len : 1;
  const isRound = aspect < 1.08 && outerR > 1 && (stdR / outerR) < 0.14;
  const wallEst = outerR - innerR;
  const wall = wallEst >= 0.5 && wallEst <= Math.min(crossA.len, crossB.len) / 2 - 0.5
    ? Math.round(wallEst * 10) / 10
    : 3.0;

  return {
    vertexCount: n,
    length: Math.round(lengthAxis.len * 10) / 10,
    crossA: Math.round(crossA.len * 10) / 10,
    crossB: Math.round(crossB.len * 10) / 10,
    outerR,
    innerR,
    wall,
    isRound,
    isSquare: !isRound && aspect < 1.08,
    lengthAxis,
    crossAxes: [crossA, crossB],
  };
}

/**
 * Converts a single OCCT triangulated mesh node into a TubeCAM `job` object.
 * Uses exact B-rep vertex coordinates and face metadata from OpenCascade.
 */
function meshToJob(mesh, fallbackName = 'OCCT Part') {
  const positions = mesh?.attributes?.position?.array;
  if (!positions || positions.length < 9) return null;
  const stats = analyzeVertices(positions);
  if (!stats || stats.length < 10) return null;

  const tubeLimits = { shape: 'round', od: 60 };
  const rawTube = {
    shape: stats.isRound ? 'round' : (stats.isSquare ? 'square' : 'rect'),
    od: clamp(stats.crossA, [10, 600]),
    width: clamp(stats.crossA, [10, 400]),
    height: clamp(stats.crossB, [10, 400]),
    corner: stats.isRound ? 6 : clamp(Math.round(Math.min(stats.crossA, stats.crossB) * 0.12 * 10) / 10, [1, 20]),
    wall: clamp(stats.wall, tubeLimit({
      shape: stats.isRound ? 'round' : 'rect',
      od: stats.crossA,
      width: stats.crossA,
      height: stats.crossB,
    }, 'wall')),
    length: clamp(stats.length, tubeLimit(tubeLimits, 'length')),
    material: 'mild',
  };

  const triCount = mesh.index?.array ? Math.floor(mesh.index.array.length / 3) : Math.floor(stats.vertexCount / 3);
  const brepFaceCount = Array.isArray(mesh.brep_faces) ? mesh.brep_faces.length : 0;

  return {
    job: {
      id: newId(),
      name: (mesh.name && String(mesh.name).trim()) || fallbackName,
      tube: fitTube(rawTube),
      left: newEnd('straight'),
      right: newEnd('straight'),
      openings: [],
      process: {},
    },
    stats: {
      vertexCount: stats.vertexCount,
      triangleCount: triCount,
      brepFaceCount,
      detectedLength: stats.length,
      detectedCrossA: stats.crossA,
      detectedCrossB: stats.crossB,
      detectedWall: stats.wall,
      shape: rawTube.shape,
    },
  };
}

/**
 * Parses a STEP, IGES, or BREP buffer with the real OpenCascade WASM kernel.
 * Returns `{ ok, kernel, format, parts, job, stats, warnings }`.
 */
export async function parseWithOcct(buffer, format, filename = 'part.step', options = {}) {
  const occt = await loadOcctKernel(options);
  if (!occt) {
    return { ok: false, kernel: 'unavailable', error: 'OpenCascade WASM kernel (occt-import-js) is not loaded in this runtime.' };
  }

  const bytes = buffer instanceof Uint8Array
    ? buffer
    : (typeof buffer === 'string' ? new TextEncoder().encode(buffer) : new Uint8Array(buffer));

  const params = {
    linearUnit: 'millimeter',
    linearDeflectionType: 'bounding_box_ratio',
    linearDeflection: 0.002,
    angularDeflection: 0.25,
  };

  let res;
  if (format === 'step') res = occt.ReadStepFile(bytes, params);
  else if (format === 'iges') res = occt.ReadIgesFile(bytes, params);
  else if (format === 'brep') res = occt.ReadBrepFile(bytes, params);
  else return { ok: false, kernel: 'occt', error: `Unsupported OCCT format: ${format}` };

  if (!res?.success || !Array.isArray(res.meshes) || !res.meshes.length) {
    return { ok: false, kernel: 'occt', error: 'OpenCascade parsed the file but found no solid meshes.' };
  }

  const stem = String(filename).replace(/\.(step|stp|iges|igs|brep)$/i, '').replace(/[_-]+/g, ' ').trim() || 'CAD Tube';
  const parts = [];
  for (let i = 0; i < res.meshes.length; i++) {
    const extracted = meshToJob(res.meshes[i], res.meshes.length > 1 ? `${stem} #${i + 1}` : stem);
    if (extracted) parts.push(extracted);
  }

  if (!parts.length) {
    return { ok: false, kernel: 'occt', error: 'OpenCascade meshes did not contain valid tube dimensions (>= 10 mm).' };
  }

  const totalTris = parts.reduce((s, p) => s + p.stats.triangleCount, 0);
  const totalFaces = parts.reduce((s, p) => s + p.stats.brepFaceCount, 0);

  return {
    ok: true,
    kernel: 'occt',
    kernelVersion: 'occt-import-js 0.0.23 (OpenCascade B-rep)',
    format,
    products: parts.map(p => p.job.name),
    partCount: parts.length,
    detectedHoles: 0,
    totalTriangles: totalTris,
    totalBrepFaces: totalFaces,
    parts,
    job: parts[0].job,
    warnings: [
      `Parsed with real OpenCascade B-rep kernel (${totalFaces} faces, ${totalTris} triangles, ${parts.length} solid${parts.length === 1 ? '' : 's'}). Verify miter angles, wall thickness, and holes before cutting.`,
      ...(parts.length > 1 ? [`Assembly split into ${parts.length} separate solids ready for tube nesting.`] : []),
    ],
  };
}

/** Helper to keep unused import lint happy while opening slot for future B-rep hole projection. */
export const _occtHoleHelper = (x, size) => ({ ...newOpening('hole', x), size });
