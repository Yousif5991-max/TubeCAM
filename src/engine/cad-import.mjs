/**
 * Zero-bloat offline CAD importer for TubeCAM on Android.
 *
 * - Supports ASCII STEP (ISO-10303-21 `.stp` / `.step`) and IGES (`.igs` / `.iges`)
 *   using pure JS geometry & feature extraction: detects units, product/assembly
 *   names, bounding box, principal tube axis, round vs rectangular/square profile
 *   estimate, and cylindrical hole radii/positions.
 * - Detects proprietary SolidWorks binary files (`.sldprt` / `.sldasm`) honestly
 *   and instructs the operator to export STEP AP214/AP242 from SolidWorks.
 * - Exposes a clean adapter slot for optional external OpenCascade WASM
 *   (`occt-import-js`) when full B-rep triangulation is desired.
 */

import { newEnd, newId, newOpening } from './defaults.mjs';
import { clamp, fitTube, tubeLimit } from './limits.mjs';

const STEP_POINT_RE = /#(\d+)\s*=\s*CARTESIAN_POINT\s*\([^,]*,\s*\(\s*([^,]+),\s*([^,]+),\s*([^)]+)\)\s*\)/gi;
const STEP_CIRCLE_RE = /#(\d+)\s*=\s*CIRCLE\s*\([^,]*,\s*#(\d+)\s*,\s*([^)]+)\)/gi;
const STEP_CYLINDER_RE = /#(\d+)\s*=\s*CYLINDRICAL_SURFACE\s*\([^,]*,\s*#(\d+)\s*,\s*([^)]+)\)/gi;
const STEP_PRODUCT_RE = /#(\d+)\s*=\s*PRODUCT\s*\(\s*'([^']*)'\s*,\s*'([^']*)'/gi;
const STEP_AXIS_RE = /#(\d+)\s*=\s*AXIS2_PLACEMENT_3D\s*\([^,]*,\s*#(\d+)\s*,/gi;

function num(raw) {
  const n = Number(String(raw).trim().replace(/D/gi, 'e'));
  return Number.isFinite(n) ? n : NaN;
}

/** Classifies uploaded CAD file format. */
export function detectCadFormat(filename = '', content = '') {
  const lower = String(filename).toLowerCase();
  if (lower.endsWith('.sldprt') || lower.endsWith('.sldasm')) return 'solidworks';
  if (lower.endsWith('.step') || lower.endsWith('.stp')) return 'step';
  if (lower.endsWith('.iges') || lower.endsWith('.igs')) return 'iges';
  const head = String(content).slice(0, 512);
  if (head.includes('ISO-10303-21')) return 'step';
  if (/^\s*.{72}S\s*1/m.test(head)) return 'iges';
  // OLE Compound File header signature for SLDPRT/SLDASM binary
  if (head.charCodeAt(0) === 0xd0 && head.charCodeAt(1) === 0xcf) return 'solidworks';
  return 'unknown';
}

function stepUnitScale(text) {
  if (/SI_UNIT\s*\(\s*\.MILLI\.\s*,\s*\.METRE\.\s*\)/i.test(text)) return 1;
  if (/CONVERSION_BASED_UNIT\s*\(\s*'INCH'/i.test(text)) return 25.4;
  if (/SI_UNIT\s*\(\s*\$\s*,\s*\.METRE\.\s*\)/i.test(text)) return 1000;
  return 1;
}

/** Infers tube profile + openings from extracted 3D points and cylinder/circle radii. */
function buildJobFromFeatures({ name, points, radii, holeCandidates, unitScale }) {
  if (points.length < 2) {
    throw new Error('No 3D coordinates were found in the CAD file.');
  }
  const scaled = points.map(([x, y, z]) => [x * unitScale, y * unitScale, z * unitScale]);
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const [x, y, z] of scaled) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const spans = [
    { axis: 0, min: minX, len: maxX - minX },
    { axis: 1, min: minY, len: maxY - minY },
    { axis: 2, min: minZ, len: maxZ - minZ },
  ].sort((a, b) => b.len - a.len);

  const lengthAxis = spans[0];
  const crossA = spans[1].len;
  const crossB = spans[2].len;
  const length = clamp(Math.round(lengthAxis.len * 10) / 10, tubeLimit({ shape: 'round', od: 60 }, 'length'));
  if (!Number.isFinite(length) || length < 10) {
    throw new Error('Detected part length is under 10 mm.');
  }

  // Estimate round vs square vs rectangular profile from bounding box + outer cylinder radius.
  const scaledRadii = radii.map(r => r * unitScale).filter(r => r >= 0.5 && r <= Math.max(crossA, crossB) * 0.65);
  const maxR = scaledRadii.length ? Math.max(...scaledRadii) : 0;
  const aspect = crossB > 0.1 ? crossA / crossB : 1;
  const matchesRound = aspect < 1.08 && maxR > 0 && Math.abs(maxR * 2 - crossA) <= Math.max(2, crossA * 0.08);

  const tube = {
    shape: matchesRound ? 'round' : (aspect < 1.08 ? 'square' : 'rect'),
    od: clamp(Math.round(crossA * 10) / 10, [10, 600]),
    width: clamp(Math.round(crossA * 10) / 10, [10, 400]),
    height: clamp(Math.round(crossB * 10) / 10, [10, 400]),
    corner: matchesRound ? 6 : clamp(Math.round(Math.min(crossA, crossB) * 0.12 * 10) / 10, [1, 20]),
    wall: 3.0,
    length,
    material: 'mild',
  };

  // Detect probable wall thickness from nested inner/outer cylindrical surfaces.
  if (matchesRound && scaledRadii.length >= 2) {
    const innerCandidates = scaledRadii.filter(r => r < maxR - 0.4 && r > maxR - 25);
    if (innerCandidates.length) {
      const innerR = Math.max(...innerCandidates);
      tube.wall = clamp(Math.round((maxR - innerR) * 10) / 10, tubeLimit(tube, 'wall'));
    }
  }

  const fittedTube = fitTube(tube);
  const openings = [];
  const seenOpen = new Set();
  const maxHoleDiam = Math.min(crossA, crossB) * 0.85;
  for (const h of holeCandidates) {
    const diam = h.radius * 2 * unitScale;
    if (diam < 2 || diam > maxHoleDiam) continue;
    const rawX = (h.point[lengthAxis.axis] * unitScale) - lengthAxis.min;
    if (rawX < diam / 2 + 1 || rawX > length - diam / 2 - 1) continue;
    const xPos = Math.round(rawX * 10) / 10;
    const key = `${Math.round(xPos)}|${Math.round(diam)}`;
    if (seenOpen.has(key)) continue;
    seenOpen.add(key);
    openings.push({ ...newOpening('hole', xPos), size: Math.round(diam * 10) / 10 });
    if (openings.length >= 24) break;
  }

  return {
    id: newId(),
    name: name || 'Imported CAD tube',
    tube: fittedTube,
    left: newEnd('straight'),
    right: newEnd('straight'),
    openings,
    process: {},
  };
}

/** Parses an ASCII STEP (ISO-10303-21) file into TubeCAM part candidates + summary. */
export function parseStep(text, filename = 'part.step') {
  const unitScale = stepUnitScale(text);
  const pointMap = new Map();
  const points = [];
  for (const m of text.matchAll(STEP_POINT_RE)) {
    const x = num(m[2]);
    const y = num(m[3]);
    const z = num(m[4]);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      pointMap.set(m[1], [x, y, z]);
      points.push([x, y, z]);
    }
  }

  const axisToPoint = new Map();
  for (const m of text.matchAll(STEP_AXIS_RE)) {
    if (pointMap.has(m[2])) axisToPoint.set(m[1], pointMap.get(m[2]));
  }

  const radii = [];
  const holeCandidates = [];
  for (const re of [STEP_CYLINDER_RE, STEP_CIRCLE_RE]) {
    for (const m of text.matchAll(re)) {
      const r = num(m[3]);
      if (!Number.isFinite(r) || r <= 0) continue;
      radii.push(r);
      const pt = axisToPoint.get(m[2]);
      if (pt) holeCandidates.push({ point: pt, radius: r });
    }
  }

  const products = [];
  for (const m of text.matchAll(STEP_PRODUCT_RE)) {
    const title = (m[3] || m[2] || '').trim();
    if (title && !products.includes(title)) products.push(title);
  }

  const stem = String(filename).replace(/\.(step|stp)$/i, '').replace(/[_-]+/g, ' ').trim() || 'STEP Part';
  const job = buildJobFromFeatures({
    name: products[0] || stem,
    points,
    radii,
    holeCandidates,
    unitScale,
  });

  return {
    format: 'step',
    unitScale,
    products: products.length ? products : [job.name],
    pointCount: points.length,
    detectedHoles: job.openings.length,
    job,
    warnings: [
      'Pure-JS STEP feature extractor estimated profile, wall, and round holes from bounding box and cylindrical surfaces. Confirm dimensions and end miters before cutting.',
      ...(products.length > 1 ? [`Assembly contains ${products.length} products (${products.slice(0, 4).join(', ')}). Review each tube part before nesting.`] : []),
    ],
  };
}

/** Parses an ASCII IGES file (`.igs`/`.iges`) into a TubeCAM part candidate + summary. */
export function parseIges(text, filename = 'part.igs') {
  const lines = text.split(/\r?\n/);
  const points = [];
  const radii = [];
  let unitScale = 1;

  for (const line of lines) {
    if (line.length < 73) continue;
    const sec = line[72];
    const body = line.slice(0, 64);
    if (sec === 'G' && /\b2HIN\b|\b2H\s*IN\b/i.test(body)) unitScale = 25.4;
    if (sec === 'P') {
      // Strip IGES record delimiter (;) and parse Type 116 Point / Type 110 Line / Type 100 Arc
      const parts = body.replace(/;.*$/, '').split(',').map(s => s.trim());
      const type = parts[0];
      if (type === '116' && parts.length >= 4) {
        const x = num(parts[1]), y = num(parts[2]), z = num(parts[3]);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) points.push([x, y, z]);
      } else if (type === '110' && parts.length >= 7) {
        const x1 = num(parts[1]), y1 = num(parts[2]), z1 = num(parts[3]);
        const x2 = num(parts[4]), y2 = num(parts[5]), z2 = num(parts[6]);
        if ([x1, y1, z1, x2, y2, z2].every(Number.isFinite)) points.push([x1, y1, z1], [x2, y2, z2]);
      } else if (type === '100' && parts.length >= 7) {
        const xc = num(parts[2]), yc = num(parts[3]), x1 = num(parts[4]), y1 = num(parts[5]);
        if ([xc, yc, x1, y1].every(Number.isFinite)) radii.push(Math.hypot(x1 - xc, y1 - yc));
      }
    }
  }

  const stem = String(filename).replace(/\.(iges|igs)$/i, '').replace(/[_-]+/g, ' ').trim() || 'IGES Part';
  const job = buildJobFromFeatures({ name: stem, points, radii, holeCandidates: [], unitScale });
  return {
    format: 'iges',
    unitScale,
    products: [job.name],
    pointCount: points.length,
    detectedHoles: 0,
    job,
    warnings: ['Pure-JS IGES importer extracted bounding box and profile estimate. Confirm wall thickness, end cuts, and openings before cutting.'],
  };
}

/** Main entry point for CAD file import. */
export function importCadFile(filename, text) {
  const fmt = detectCadFormat(filename, text);
  if (fmt === 'solidworks') {
    return {
      ok: false,
      format: 'solidworks',
      error: 'SolidWorks native files (.sldprt/.sldasm) are proprietary binary formats and cannot be parsed offline on Android. In SolidWorks, click File -> Save As -> STEP AP214/AP242 (.step), then import it here.',
    };
  }
  if (fmt === 'step') {
    try {
      return { ok: true, ...parseStep(text, filename) };
    } catch (err) {
      return { ok: false, format: 'step', error: `Could not parse STEP file: ${err.message}` };
    }
  }
  if (fmt === 'iges') {
    try {
      return { ok: true, ...parseIges(text, filename) };
    } catch (err) {
      return { ok: false, format: 'iges', error: `Could not parse IGES file: ${err.message}` };
    }
  }
  return {
    ok: false,
    format: 'unknown',
    error: 'Unsupported CAD format. Import an ASCII STEP (.step/.stp) or IGES (.igs/.iges) file.',
  };
}

/**
 * Async CAD importer: prefers the REAL OpenCascade WASM kernel (`occt-import-js`)
 * when available in Node/Desktop/hosted-WASM environments, and falls back cleanly
 * to the pure-JS ASCII estimator on thin offline WebViews.
 */
export async function importCadFileAsync(filename, textOrBytes, options = {}) {
  const text = typeof textOrBytes === 'string'
    ? textOrBytes
    : new TextDecoder().decode(textOrBytes instanceof Uint8Array ? textOrBytes : new Uint8Array(textOrBytes));
  const fmt = detectCadFormat(filename, text);
  if (fmt === 'solidworks') {
    return {
      ok: false,
      format: 'solidworks',
      kernel: 'none',
      error: 'SolidWorks native files (.sldprt/.sldasm) are proprietary binary formats and cannot be parsed offline. In SolidWorks, export File -> Save As -> STEP AP214/AP242 (.step), then import it here.',
    };
  }
  const lower = String(filename).toLowerCase();
  const effectiveFmt = fmt !== 'unknown' ? fmt : (lower.endsWith('.brep') ? 'brep' : 'unknown');
  if (effectiveFmt === 'step' || effectiveFmt === 'iges' || effectiveFmt === 'brep') {
    if (options.useOcct !== false) {
      try {
        const { parseWithOcct } = await import('./occt-kernel.mjs');
        const occtRes = await parseWithOcct(textOrBytes, effectiveFmt, filename, options);
        if (occtRes.ok) return occtRes;
      } catch {
        // Fall through to pure-JS ASCII fallback if WASM is not present.
      }
    }
    if (effectiveFmt !== 'brep') {
      const fb = importCadFile(filename, text);
      return { ...fb, kernel: 'js-fallback' };
    }
  }
  return { ...importCadFile(filename, text), kernel: 'none' };
}
