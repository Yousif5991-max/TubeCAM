/** Smallest and largest values the app accepts, for controls and the assistant alike. */

const TUBE = { od: [10, 600], width: [10, 400], height: [10, 400], length: [10, 12000], wall: [0.5, 25] };
const END = { turn: [0, 360], mate: [10, 2000], offset: [-300, 300] };
const OPENING = {
  size: [2, 600], length: [2, 4000], width: [2, 600], sides: [3, 12], angle: [30, 90], turn: [-180, 180],
  count: [1, 100], pitch: [1, 6000], at: [0, 360], offset: [-400, 400],
};
const PROCESS = {
  feed: [100, 80000],
  kerf: [0.05, 2.5],
  pierceDelay: [0, 10],
  laserPower: [1, 100],
  gasPressureBar: [0.2, 25],
  focusMm: [-10, 10],
};

export const MAX_TOTAL_CUTS = 200;

export const clamp = (value, [min, max]) => Math.min(max, Math.max(min, value));

export function tubeLimit(tube, key) {
  const across = tube.shape === 'round' ? tube.od : Math.min(tube.width, tube.shape === 'square' ? tube.width : tube.height);
  if (key === 'wall') return [TUBE.wall[0], Math.min(TUBE.wall[1], across / 2 - 1)];
  if (key === 'corner') return [0.5, across / 2 - 0.5];
  return TUBE[key];
}

export function endLimit(end, key) {
  if (key === 'angle') return end.type === 'saddle' ? [30, 90] : [0, 75];
  return END[key];
}

export function openingLimit(job, opening, key) {
  if (key === 'x') return [0, job.tube.length];
  if (key === 'around') return [1, job.tube.shape === 'round' ? 24 : 4];
  if (key === 'corner') return [0, Math.min(opening.length, opening.width) / 2];
  return OPENING[key];
}

export const processLimit = key => PROCESS[key];

/** Keeps wall and corner possible after the outside size changes. */
export function fitTube(tube) {
  const wall = clamp(tube.wall, tubeLimit(tube, 'wall'));
  return { ...tube, wall, corner: clamp(tube.corner, tubeLimit(tube, 'corner')) };
}
