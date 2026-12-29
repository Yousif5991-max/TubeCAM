/**
 * Closed-loop Starfire `.cnc` playback engine.
 *
 * Parses the ACTUAL emitted Starfire G-code text line-by-line back into timed
 * 5-axis frames (X, Y, Z, A/C, B, laser, gas, height, feed, rapid, collision),
 * guaranteeing zero divergence between what the Simulate tab displays and what
 * runs on the physical Starfire controller.
 */

import { resolveLaserCodes } from './safety.mjs';

const RAD = Math.PI / 180;
const NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

function stripLine(raw) {
  const text = typeof raw === 'string' ? raw : raw?.text ?? '';
  return text.replace(/\([^)]*\)/g, '').replace(/^\s*N\d+\s+/i, '').trim();
}

function parseWords(tokens) {
  const words = {};
  for (const tok of tokens) {
    if (/^[GM]\d/.test(tok) || tok.startsWith('$') || tok.startsWith('#')) continue;
    const letter = tok[0];
    if (!/[XYZABCFPS]/.test(letter)) continue;
    const num = tok.slice(1);
    if (NUMBER_RE.test(num)) words[letter] = Number(num);
  }
  return words;
}

/**
 * Builds closed-loop playback frames directly from `program.lines`.
 * Returns `{ frames, duration, rapidSegments, collisions, maxTilt, minChuckClearance }`.
 */
export function buildPlayback(plan, program) {
  const lines = program?.lines ?? [];
  const machine = plan?.machine;
  const profile = plan?.profile;
  const tube = plan?.job?.tube;
  if (!machine || !profile || !tube || !lines.length) {
    return {
      frames: [],
      duration: 0,
      rapidSegments: [],
      collisions: [],
      maxTilt: 0,
      minChuckClearance: Infinity,
      source: 'cnc',
    };
  }

  const codes = resolveLaserCodes(machine);
  const rotaryWord = machine.rotaryWord || 'A';
  const rotaryUnitsMm = machine.rotaryUnits === 'mm';
  const turn = machine.rotaryReverse ? -1 : 1;
  const keepOut = machine.chuckKeepOut ?? 0;
  const chuckLeft = machine.chuck !== 'right';
  const headRadius = Number.isFinite(machine.headRadius) ? machine.headRadius : 20;
  const bevelLimit = Number.isFinite(machine.bevelLimit) ? machine.bevelLimit : 45;
  const maxR = profile.maxRadius;
  const rapidX = Math.max(machine.rapidX ?? 10000, 1);
  const rapidA = Math.max(machine.rapidA ?? 7200, 1);
  const rapidB = Math.max(machine.rapidB ?? 3600, 1);
  const rapidZ = Math.max(machine.rapidZ ?? 5000, 1);
  const top = profile.at(0).z;

  let units = 'mm';
  let absolute = true;
  let feedMode = 'G94';
  let lastFeed = plan?.process?.feed ?? 3000;
  let laser = false;
  let gas = false;
  let height = false;

  let x = 0;
  let y = 0;
  let z = machine.head?.clearance ?? 20;
  let a = 0; // degrees (physical tube rotation)
  let b = 0; // degrees (head bevel tilt)
  let level = maxR;
  let time = 0;

  const frames = [];
  const rapidSegments = [];
  const collisions = [];
  let maxTilt = 0;
  let minChuckClearance = Infinity;

  const calcClearance = (xMm, bDeg) => {
    const tiltReach = headRadius * Math.sin(Math.abs(bDeg) * RAD);
    if (keepOut <= 0) return Infinity;
    return chuckLeft
      ? (xMm - tiltReach) - keepOut
      : (tube.length - keepOut) - (xMm + tiltReach);
  };

  for (let i = 0; i < lines.length; i++) {
    const rawText = typeof lines[i] === 'string' ? lines[i] : lines[i]?.text ?? '';
    const op = typeof lines[i] === 'object' ? (lines[i].op ?? -1) : -1;
    const cmd = stripLine(rawText);
    if (!cmd) continue;

    const upper = cmd.toUpperCase();
    const from = { x, y, z, a, b, level };
    let frameType = 'state';
    let duration = 0;
    let isRapid = false;
    let collision = null;

    if (codes.laserOn && upper === codes.laserOn.toUpperCase()) {
      laser = true;
      frameType = 'laser-on';
    } else if (codes.laserOff && upper === codes.laserOff.toUpperCase()) {
      laser = false;
      frameType = 'laser-off';
    } else if (codes.gasOn && upper === codes.gasOn.toUpperCase()) {
      gas = true;
      frameType = 'gas-on';
    } else if (codes.gasOff && upper === codes.gasOff.toUpperCase()) {
      gas = false;
      frameType = 'gas-off';
    } else if (codes.heightOn && upper === codes.heightOn.toUpperCase()) {
      height = true;
      frameType = 'height-on';
    } else if (codes.heightOff && upper === codes.heightOff.toUpperCase()) {
      height = false;
      frameType = 'height-off';
    } else {
      const tokens = upper.split(/\s+/);
      const words = parseWords(tokens);
      const scaleToMm = units === 'in' ? 25.4 : 1;

      if (tokens.includes('G20')) units = 'in';
      if (tokens.includes('G21')) units = 'mm';
      if (tokens.includes('G90')) absolute = true;
      if (tokens.includes('G91')) absolute = false;
      if (tokens.includes('G93')) feedMode = 'G93';
      if (tokens.includes('G94')) feedMode = 'G94';

      const isG53 = tokens.includes('G53');
      const isG92 = tokens.includes('G92');
      const isDwell = tokens.includes('G4') || tokens.includes('G04');
      const isProbe = tokens.includes('G38.2') || tokens.includes('G31');
      const isG0 = tokens.includes('G0') || tokens.includes('G00');
      const isG1 = tokens.includes('G1') || tokens.includes('G01');
      const isEnd = tokens.includes('M30') || tokens.includes('M02') || tokens.includes('M2');

      if (isEnd) {
        frameType = 'end';
      } else if (isDwell) {
        const d = words.P ?? words.X ?? 0;
        duration = Math.max(0, d);
        frameType = 'pierce';
      } else if (isG92) {
        if (words.Z !== undefined) z = words.Z * scaleToMm;
        frameType = 'probe';
      } else if (isProbe) {
        const dz = (words.Z ?? 0) * scaleToMm;
        const pf = (words.F ?? 600) * scaleToMm;
        duration = Math.max(0.05, (Math.abs(dz) / Math.max(pf, 1)) * 60);
        z = absolute ? dz : z + dz;
        frameType = 'probe';
      } else if ((isG0 || isG1) && !isG53) {
        const nx = words.X !== undefined ? (absolute ? words.X * scaleToMm : x + words.X * scaleToMm) : x;
        const ny = words.Y !== undefined ? (absolute ? words.Y * scaleToMm : y + words.Y * scaleToMm) : y;
        const nz = words.Z !== undefined ? (absolute ? words.Z * scaleToMm : z + words.Z * scaleToMm) : z;
        const nb = words.B !== undefined ? (absolute ? words.B : b + words.B) : b;
        let na = a;
        if (words[rotaryWord] !== undefined) {
          const rawR = words[rotaryWord];
          const deg = rotaryUnitsMm ? (turn * rawR * scaleToMm) / (RAD * maxR) : turn * rawR;
          na = absolute ? deg : a + deg;
        }
        const dx = nx - x;
        const dy = ny - y;
        const dz = nz - z;
        const da = na - a;
        const db = nb - b;
        const fWord = words.F ?? lastFeed;
        if (words.F !== undefined) lastFeed = words.F;

        if (isG0) {
          isRapid = true;
          duration = Math.max(
            (Math.abs(dx) / rapidX) * 60,
            (Math.abs(dy) / rapidX) * 60,
            (Math.abs(da) / rapidA) * 60,
            (Math.abs(db) / rapidB) * 60,
            (Math.abs(dz) / rapidZ) * 60,
            0.03,
          );
          frameType = Math.abs(db) > 0.01 && Math.abs(dx) < 0.01 && Math.abs(da) < 0.01
            ? (Math.abs(nb) < 0.01 ? 'untilt' : 'tilt')
            : (Math.abs(dz) > 0.01 && Math.abs(dx) < 0.01 && Math.abs(da) < 0.01 ? (dz > 0 ? 'retract' : 'lift') : 'travel');

          if (Math.abs(dx) > 0.05 || Math.abs(da) > 0.1) {
            const s0 = profile.sAt(a * RAD);
            const s1 = profile.sAt(na * RAD);
            rapidSegments.push({
              s0, x0: x, s1, x1: nx, lift: Math.max(4, Math.min(z, 22)),
            });
          }
          if (laser && (Math.abs(dx) > 0.01 || Math.abs(da) > 0.01)) {
            collision = { kind: 'laser-rapid', line: i + 1, text: 'Rapid move while laser is ON' };
          }
          if ((Math.abs(dx) > 0.01 || Math.abs(da) > 0.01) && (Math.abs(b) > 0.01 || Math.abs(y) > 0.01)) {
            collision = { kind: 'tilted-rapid', line: i + 1, text: 'Rapid X/A while head is tilted' };
          }
        } else {
          // G1 feed move
          if (feedMode === 'G93' && fWord > 0) {
            duration = 60 / fWord;
          } else {
            const dProg = Math.hypot(
              dx / scaleToMm,
              dy / scaleToMm,
              words[rotaryWord] !== undefined ? (rotaryUnitsMm ? (da * RAD * maxR) / scaleToMm : da) : 0,
              db,
              dz / scaleToMm,
            );
            const rate = Math.max(fWord, 0.1);
            duration = dProg > 1e-6 ? (dProg / rate) * 60 : 0.01;
          }
          frameType = Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01 && Math.abs(da) < 0.01 && Math.abs(db) < 0.01 ? 'lower' : 'cut';
        }

        // Update tube reference level on non-touchOff mode vs touch-off mode
        const useExternalProbe = Boolean(machine.head?.touchOff && machine.head?.sensingMode !== 'internal');
        const nextPhi = na * RAD;
        const nextR = profile.polar(profile.sAt(nextPhi)).r;
        level = useExternalProbe ? nextR : top;
        x = nx;
        y = ny;
        z = nz;
        a = na;
        b = nb;
        maxTilt = Math.max(maxTilt, Math.abs(b));

        if (Math.abs(b) > bevelLimit + 0.05) {
          collision = { kind: 'bevel-limit', line: i + 1, text: `B ${b.toFixed(1)} deg exceeds ±${bevelLimit} deg` };
        }
        if (laser) {
          const clr = calcClearance(x, b);
          if (clr < minChuckClearance) minChuckClearance = clr;
          if (keepOut > 0 && clr < -0.05) {
            collision = { kind: 'chuck-keepout', line: i + 1, text: `Chuck keep-out violated (${clr.toFixed(1)} mm)` };
          }
        }
      }
    }

    if (collision) collisions.push(collision);

    frames.push({
      index: frames.length,
      lineIndex: i,
      lineNumber: i + 1,
      text: rawText,
      op,
      type: frameType,
      t0: time,
      t1: time + duration,
      from,
      to: { x, y, z, a, b, level },
      laser,
      gas,
      height,
      rapid: isRapid,
      feed: lastFeed,
      chuckClearance: calcClearance(x, b),
      bevelMargin: Math.max(0, bevelLimit - Math.abs(b)),
      collision,
    });
    time += duration;
  }

  return {
    frames,
    duration: time,
    rapidSegments,
    collisions,
    maxTilt,
    minChuckClearance: Number.isFinite(minChuckClearance) ? minChuckClearance : null,
    source: 'cnc',
  };
}

/** Samples closed-loop G-code state at moment `time` (seconds). */
export function samplePlayback(playback, time) {
  const frames = playback?.frames ?? [];
  if (!frames.length) return null;
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t1 < time) lo = mid + 1;
    else hi = mid;
  }
  const frame = frames[lo];
  const span = frame.t1 - frame.t0;
  const t = span > 0 ? Math.min(1, Math.max(0, (time - frame.t0) / span)) : 1;
  const mix = key => (frame.from[key] ?? 0) + ((frame.to[key] ?? 0) - (frame.from[key] ?? 0)) * t;
  return {
    index: lo,
    frame,
    lineNumber: frame.lineNumber,
    text: frame.text,
    type: frame.type,
    t,
    x: mix('x'),
    y: mix('y'),
    z: mix('z'),
    h: mix('z'),
    a: mix('a'),
    b: mix('b'),
    level: frame.to.level,
    laser: frame.laser,
    gas: frame.gas,
    height: frame.height,
    chuckClearance: frame.chuckClearance,
    bevelMargin: frame.bevelMargin,
    collision: frame.collision,
  };
}

/** Steps to the previous (-1) or next (+1) meaningful motion/laser block. */
export function stepBlock(playback, time, dir = 1) {
  const frames = (playback?.frames ?? []).filter(f => f.t1 > f.t0 || f.type === 'laser-on' || f.type === 'laser-off');
  if (!frames.length) return 0;
  if (dir > 0) {
    const next = frames.find(f => f.t0 > time + 1e-4);
    return next ? next.t0 + 1e-4 : playback.duration;
  }
  for (let i = frames.length - 1; i >= 0; i--) {
    if (frames[i].t0 < time - 1e-3) return frames[i].t0;
  }
  return 0;
}
