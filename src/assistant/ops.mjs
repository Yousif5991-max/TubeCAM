/**
 * Changes to a part, as a list of plain operations. The on-device reader and
 * Claude both answer with this list, and it is the only way either can change
 * the part: unknown fields are dropped and values are held inside the limits.
 *
 *   { op: 'tube',    set }           outside size, wall, length, material
 *   { op: 'end',     target, set }   target is 'left' or 'right'
 *   { op: 'add',     type, set }     a new opening
 *   { op: 'change',  target, set }   target is an opening id
 *   { op: 'remove',  target }
 *   { op: 'process', set }
 */

import { newEnd, newOpening } from '../engine/defaults.mjs';
import { clamp, endLimit, fitTube, openingLimit, processLimit, tubeLimit } from '../engine/limits.mjs';
import { MATERIALS } from '../engine/materials.mjs';
import { END_TYPES, OPENING_TYPES } from '../engine/shapes.mjs';
import { degrees, endName, length, openingName, openingSize, tubeSummary } from '../state/format.mjs';

export const WORDS = {
  shape: ['round', 'square', 'rect'],
  material: Object.keys(MATERIALS),
  type: END_TYPES,
  fit: ['outside', 'inside'],
  face: ['top', 'back', 'bottom', 'front'],
};

export const NUMBERS = {
  tube: ['od', 'width', 'height', 'corner', 'wall', 'length'],
  end: ['angle', 'turn', 'mate', 'offset'],
  opening: ['x', 'at', 'offset', 'count', 'pitch', 'around', 'size', 'length', 'width', 'corner', 'sides', 'angle', 'turn'],
  process: ['feed', 'kerf', 'pierceDelay'],
};

const WHOLE = new Set(['count', 'around', 'sides']);

/** Copies the usable values of `set` onto `base`, one by one because limits can depend on each other. */
function merge(base, set, numbers, words, limit, warnings) {
  const out = { ...base };
  for (const key of words) if (WORDS[key].includes(set[key])) out[key] = set[key];
  for (const key of numbers) {
    if (!Number.isFinite(set[key])) continue;
    const range = limit(out, key);
    const value = clamp(set[key], range);
    const final = WHOLE.has(key) ? Math.round(value) : Math.round(value * 1000) / 1000;
    if (warnings && Math.abs(value - set[key]) > 1e-6) {
      warnings.push(`${key} ${set[key]} was clamped to ${final} (allowed ${range[0]}\u2013${range[1]})`);
    }
    out[key] = final;
  }
  return out;
}

function endText(side, end, units) {
  const name = `${side === 'left' ? 'Left' : 'Right'} end: ${endName(end.type).toLowerCase()}`;
  const turned = end.turn ? `, turned ${degrees(end.turn)}` : '';
  if (end.type === 'miter') return `${name} ${degrees(end.angle)}${turned}`;
  if (end.type === 'saddle') return `${name} onto \u00d8${length(end.mate, units)} at ${degrees(end.angle)}${turned}`;
  return name;
}

function openingText(o, tube, units) {
  const many = o.count > 1 || o.around > 1;
  const name = openingName(o).toLowerCase();
  const parts = [`${o.count > 1 ? `${o.count} ` : ''}${name}${many ? 's' : ''} ${openingSize(o, units)}`];
  parts.push(o.count > 1 ? `every ${length(o.pitch, units)} from ${length(o.x, units)}` : `at ${length(o.x, units)}`);
  if (o.around > 1) parts.push(`${o.around} around`);
  if (tube.shape === 'round' && o.at) parts.push(`turned to ${degrees(o.at)}`);
  if (tube.shape !== 'round' && o.face !== 'top') parts.push(`on the ${o.face} face`);
  if (o.type === 'branch') parts.push(`leaning ${degrees(o.angle)}`);
  return parts.join(', ');
}

const PROCESS_TEXT = {
  feed: (v, units) => `Feed ${length(v, units)} per minute`,
  kerf: (v, units) => `Kerf ${length(v, units)}`,
  pierceDelay: v => `Pierce delay ${v} s`,
};

const openingLimits = job => (opening, key) => openingLimit(job, opening, key);

/** Each returns the new job, what to say about it, and the cut it touched. */
const APPLY = {
  tube(job, { set }, units, warnings) {
    const before = job.tube;
    const tube = fitTube(merge(before, set, NUMBERS.tube, ['shape', 'material'], tubeLimit, warnings));
    const say = [];
    if (tubeSummary(tube, units) !== tubeSummary(before, units)) say.push(`Tube ${tubeSummary(tube, units)}`);
    if (tube.length !== before.length) say.push(`Length ${length(tube.length, units)}`);
    if (tube.material !== before.material) say.push(MATERIALS[tube.material].name);
    return { job: { ...job, tube }, say };
  },
  end(job, { target, set }, units, warnings) {
    if (target !== 'left' && target !== 'right') return null;
    const was = job[target];
    const type = END_TYPES.includes(set.type) ? set.type : was.type;
    const base = type === was.type ? was : { ...newEnd(type), mate: was.mate };
    const end = merge(base, { ...set, type }, NUMBERS.end, ['type', 'fit'], endLimit, warnings);
    return { job: { ...job, [target]: end }, say: [endText(target, end, units)], source: target };
  },
  add(job, { type, set }, units, warnings) {
    if (!OPENING_TYPES.includes(type)) return null;
    const base = newOpening(type, Math.round(job.tube.length / 2));
    const opening = merge(base, set, NUMBERS.opening, ['face'], openingLimits(job), warnings);
    return {
      job: { ...job, openings: [...job.openings, opening] },
      say: [`Add ${openingText(opening, job.tube, units)}`], source: opening.id,
    };
  },
  change(job, { target, set }, units, warnings) {
    const was = job.openings.find(o => o.id === target);
    if (!was) return null;
    const opening = merge(was, set, NUMBERS.opening, ['face'], openingLimits(job), warnings);
    return {
      job: { ...job, openings: job.openings.map(o => (o === was ? opening : o)) },
      say: [`Change to ${openingText(opening, job.tube, units)}`], source: target,
    };
  },
  remove(job, { target }, units) {
    const was = job.openings.find(o => o.id === target);
    if (!was) return null;
    return { job: { ...job, openings: job.openings.filter(o => o !== was) }, say: [`Remove ${openingText(was, job.tube, units)}`] };
  },
  process(job, { set }, units, warnings) {
    const process = merge({}, set, NUMBERS.process, [], (_, key) => processLimit(key), warnings);
    return { job: { ...job, process: { ...job.process, ...process } }, say: Object.entries(process).map(([key, value]) => PROCESS_TEXT[key](value, units)) };
  },
};

/** Returns the changed job, a line of text per change, and which cuts to mark. */
export function applyOps(job, ops, units = 'mm') {
  let next = job;
  const changes = [];
  const warnings = [];
  const sources = new Set();
  for (const item of ops) {
    const itemWarnings = [];
    const done = APPLY[item.op]?.(next, { ...item, set: item.set ?? {} }, units, itemWarnings);
    // Asking for what is already there is not a change.
    if (!done || JSON.stringify(done.job) === JSON.stringify(next)) continue;
    next = done.job;
    changes.push(...done.say);
    warnings.push(...itemWarnings);
    if (done.source) sources.add(done.source);
  }
  const stillThere = s => s === 'left' || s === 'right' || next.openings.some(o => o.id === s);
  return { job: next, changes, warnings, sources: [...sources].filter(stillThere) };
}
