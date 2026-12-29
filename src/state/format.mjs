/** Numbers as people read them. Everything inside the app is mm and degrees. */

const trim = (value, digits) => String(Number(value.toFixed(digits)));

export const toShown = (mm, units) => (units === 'in' ? mm / 25.4 : mm);
export const lengthDigits = units => (units === 'in' ? 3 : 1);

export const length = (mm, units) => `${trim(toShown(mm, units), lengthDigits(units))} ${units === 'in' ? 'in' : 'mm'}`;
export const bare = (mm, units) => trim(toShown(mm, units), lengthDigits(units));
export const degrees = value => `${trim(value, 1)}\u00b0`;

export function clock(seconds) {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const SIDES_OF = { 0: 'top', 90: 'back', 180: 'bottom', 270: 'front' };
/** Position round the tube: a side where there is a word for it, otherwise the angle. */
export const side = angle => SIDES_OF[angle % 360] ?? degrees(angle);

const END_NAMES = { straight: 'Straight', miter: 'Miter', saddle: 'Saddle', none: 'Not cut' };
const OPENING_NAMES = { hole: 'Round hole', slot: 'Slot', rect: 'Rectangle', polygon: 'Polygon', branch: 'Branch hole' };
const SIDES = { 3: 'Triangle', 5: 'Pentagon', 6: 'Hexagon', 8: 'Octagon' };

export const endName = type => END_NAMES[type];
export const openingName = cut => (cut.type === 'polygon' ? SIDES[Math.round(cut.sides)] ?? `${cut.sides}-sided` : OPENING_NAMES[cut.type]);

export function endSummary(end, units) {
  if (end.type === 'miter') return `${degrees(end.angle)}, long side ${SIDES_OF[end.turn % 360] ? 'on' : 'at'} ${side(end.turn)}`;
  if (end.type === 'saddle') return `Onto \u00d8${bare(end.mate, units)} at ${degrees(end.angle)}`;
  if (end.type === 'none') return 'Uses the stock end as it is';
  return 'Square across';
}

export function openingSize(cut, units) {
  if (cut.type === 'hole' || cut.type === 'branch') return `\u00d8${bare(cut.size, units)}`;
  if (cut.type === 'polygon') return `${bare(cut.size, units)} across`;
  return `${bare(cut.length, units)} \u00d7 ${bare(cut.width, units)}`;
}

const FACE_NAMES = { top: 'top face', back: 'back face', bottom: 'bottom face', front: 'front face' };

export function openingSummary(cut, tube, units) {
  const parts = [openingSize(cut, units)];
  if (cut.type === 'branch') parts.push(`at ${degrees(cut.angle)}`);
  if (cut.count > 1) parts.push(`${cut.count} along, every ${bare(cut.pitch, units)}`);
  if (cut.around > 1) parts.push(`${cut.around} around`);
  if (tube.shape !== 'round') parts.push(FACE_NAMES[cut.face]);
  else parts.push(`${SIDES_OF[cut.at % 360] ? 'on' : 'at'} ${side(cut.at)}`);
  return parts.join(', ');
}

export function tubeSummary(tube, units) {
  const wall = bare(tube.wall, units);
  if (tube.shape === 'round') return `\u00d8${bare(tube.od, units)} \u00d7 ${wall}`;
  if (tube.shape === 'square') return `${bare(tube.width, units)} \u00d7 ${bare(tube.width, units)} \u00d7 ${wall}`;
  return `${bare(tube.width, units)} \u00d7 ${bare(tube.height, units)} \u00d7 ${wall}`;
}
