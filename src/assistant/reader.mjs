/**
 * Reads the requests people type most, on the device and without a network.
 *
 * Every phrase that matches is taken out of the text. Whatever is left over was
 * not understood, and that is how the app decides to pass a request to Claude.
 * Before matching, lengths are rewritten as #mm and angles as @degrees.
 */

const N = String.raw`(?<![\d.])-?\d+(?:\.\d+)?`;
const L = String.raw`(?<![@#~\d.])[#~]?${N}`;
const UNIT = String.raw`(mm|cm|m\b|inch(?:es)?|in(?!\s+(?:the|a|it|both|each)\b)\b|")`;
const NOUN = String.raw`(?:holes?|slots?|slotted|obrounds?|rectang\w*|windows?|openings?|cut-?outs?|triang\w*|pentagon\w*|hex\w*|octagon\w*|branch\w*)`;
const rx = (text, ...parts) => new RegExp(String.raw(text, ...parts));
const rxg = (text, ...parts) => new RegExp(String.raw(text, ...parts), 'g');

const MM = { mm: 1, cm: 10, m: 1000, in: 25.4, inch: 25.4, inches: 25.4, '"': 25.4 };
const INCH_UNIT = new Set(['in', 'inch', 'inches', '"']);
const COUNTS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
/** Pipe is sold by nominal size: 2 inch pipe measures 60.3 mm outside. */
const PIPE = { 0.5: 21.3, 0.75: 26.9, 1: 33.7, 1.25: 42.4, 1.5: 48.3, 2: 60.3, 2.5: 76.1, 3: 88.9, 4: 114.3 };
const FACE_ANGLE = { top: 0, back: 90, rear: 90, bottom: 180, underside: 180, front: 270 };
const FACE_NAME = { rear: 'back', underside: 'bottom' };
const SIDES = { tri: 3, pen: 5, hex: 6, oct: 8 };

const TAIL = '(?: (?:holes?|openings?|windows?|cut-?outs?))?';
const OPENINGS = [
  ['branch', rx`\bbranch(?:es)?${TAIL}\b`],
  ['slot', rx`\b(?:slotted|slots?|obrounds?)${TAIL}\b`],
  ['polygon', rx`\b(tri|pen|hex|oct)(?:ang|tag|ag)?\w*${TAIL}\b`],
  ['rect', rx`\b(?:rectang\w*|square|windows?)${TAIL}\b`],
  ['hole', rx`\b(?:round )?(?:holes?|openings?|cut-?outs?)\b`],
];

const ABOUT_OPENING = rx`\b${NOUN}\b`;
const ABOUT_PROCESS = /\b(?:feed|kerf|pierce)\b/;
const ABOUT_END = rx`\b(?:ends?|mit(?:er|re)\w*|saddles?|cop(?:e|ed|ing)|notch\w*|fish-?\s?mouth\w*|bevel\w*|(?:square|straight) cut)\b|\bcut\b[^#]*@|@\S+ cut\b|\b(?:left|right|both)\s+@`;
const ABOUT_TUBE = /\b(?:tubes?|tubing|pipes?|section|material|stainless|inox|alumin\w+|steel|wall|od)\b/;
const REMOVE = /\b(?:remove|delete|clear|get rid of|no)\b/;
const FILLER = /\b(?:a|an|the|of|with|in|on|at|to|for|and|x|add|cuts?|cutting|drill|punch|make|put|set|change|resize|move|shift|start(?:ing)?|please|i|we|need|want|would|like|me|my|some|it|its|is|be|are|should|from|by|that|this|those|these|also|new|into|part|tubes?|tubing|pipes?|material|section|each|all|there|have|has|give|do|now|them|ends?|sides?|along|so|mm|dia|sized?|row|equal|round|parallel)\b/g;

function normalise(text, units) {
  const toMm = (value, unit) => {
    const tag = (unit ? INCH_UNIT.has(unit) : units === 'in') ? '~' : '#';
    return `${tag}${Math.round(Number(value) * (MM[unit] ?? (units === 'in' ? 25.4 : 1)) * 1000) / 1000}`;
  };
  return ` ${text.toLowerCase()} `
    .replace(/[\u00d7*]/g, 'x')
    .replace(/[\u00f8\u2300\u2205]/g, ' dia ')
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, '')
    .replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2')
    .replace(/(\d+)[\s-]+(\d+)\/(\d+)/g, (_, whole, a, b) => String(Number(whole) + a / b))
    .replace(/(\d+)\/(\d+)/g, (_, a, b) => String(a / b))
    .replace(/\b(two|three|four|five|six|seven|eight|nine|ten|twelve)\b/g, word => COUNTS[word])
    .replace(/\ba pair of\b/g, '2')
    .replace(/\b(?:left and right|right and left|both of the)\b/g, 'both')
    .replace(rxg`(${N})[\s-]*(?:[\u00b0\u00ba]|deg(?:ree)?s?\b)`, '@$1 ')
    // 4x12 holes, 2x 40x12 slots: the first number is how many.
    .replace(rxg`\b(\d|1\d)\s*x\s*(?=(?:dia\s*)?${N}\s*(?:mm\s*)?(?:dia\s*)?(?:round )?holes\b)`, '$1 ')
    .replace(rxg`\b(\d|1\d)\s*x\s*(?=${N}\s*x\s*${N}[^x]*\b(?:slots|rectangles|windows)\b)`, '$1 ')
    .replace(rxg`${N}\s*${UNIT}?(?:\s*x\s*${N}\s*${UNIT}?)+`, chain => {
      const last = chain.match(rx`${UNIT}\s*$`)?.[1];
      const sizes = chain.trim().split(/\s*x\s*/);
      return `${sizes.map(p => toMm(parseFloat(p), p.match(rx`${UNIT}`)?.[1] ?? last)).join(' x ')} `;
    })
    .replace(rxg`(?<![#@~.\d])(${N})\s*${UNIT}`, (_, value, unit) => toMm(value, unit))
    // Several positions have to survive the split at commas.
    .replace(rxg`\bat ((?:${L}\s*(?:,\s*and|,|and|&)\s*)+${L})(?![\d.])(?!\s*(?:x|dia|round|long|wide|${NOUN})\b)`,
      (_, list) => `at ${list.split(/\s*(?:,\s*and|,|and|&)\s*/).join('|')}`);
}

/** One piece of text per thing being talked about. */
function split(text) {
  const out = [];
  for (const part of text.split(/[;\n,&]|\.(?=\s)|\bthen\b|\band\b|\bplus\b|\bwith\b(?!.*\b(?:tube|pipe)\b)/)) {
    if (!part.trim()) continue;
    const starts = [ABOUT_OPENING, ABOUT_PROCESS, ABOUT_END, ABOUT_TUBE, REMOVE].some(p => p.test(part));
    if (starts || !out.length) out.push(part);
    else out[out.length - 1] += ` ${part}`;
  }
  return out;
}

class Phrase {
  constructor(text, units) {
    this.text = text;
    this.base = units === 'in' ? 25.4 : 1;
  }

  has(pattern) {
    return pattern.test(this.text);
  }

  /** Removes the first match from the text and returns it. */
  take(pattern) {
    const m = this.text.match(pattern);
    if (m) this.text = `${this.text.slice(0, m.index)} ${this.text.slice(m.index + m[0].length)}`;
    return m;
  }

  mm(token) {
    return (token.startsWith('#') || token.startsWith('~')) ? Number(token.slice(1)) : Number(token) * this.base;
  }

  /** Takes the first pattern that matches and returns its captured length in mm. */
  length(...patterns) {
    for (const pattern of patterns) {
      const m = this.take(pattern);
      if (m) return this.mm(m.slice(1).find(Boolean));
    }
    return undefined;
  }

  leftover() {
    return this.text.replace(FILLER, ' ').replace(/[^\w#@~.\u00b0-]+/g, ' ')
      .replace(/@(\S+)/g, '$1\u00b0').replace(/[#~]/g, '').replace(/\s+\.|\s+/g, ' ').trim();
  }
}

/** A bare number in front of a plural noun is how many; anywhere else it is a size. */
function takeCount(p, noun) {
  if (!/s$/.test(noun[0].trim())) return undefined;
  const head = p.text.slice(0, noun.index);
  const m = head.match(rx`(?:^|\s)(\d{1,2})\s+(?:(?:equal|evenly|spaced|round|dia|x|${L})\s+)*$`);
  if (!m) return undefined;
  p.text = head.replace(rx`(^|\s)${m[1]}(\s+(?:(?:equal|evenly|spaced|round|dia|x|${L})\s+)*)$`, '$1 $2') + p.text.slice(noun.index);
  return Number(m[1]);
}

/** Where along the tube: one place, several, or one from each end. */
function takePlaces(p, length, moving) {
  const symmetric = p.length(rx`(${L})\s+from\s+(?:each|both)(?:\s+(?:ends?|sides?))?`);
  if (symmetric !== undefined) return { places: [symmetric, length - symmetric], fromRight: false };
  const reach = p.take(rx`\b(?:at|from${moving ? '|to' : ''})\s+((?:${L}\|)*${L})(?:\s+from\s+(?:the\s+)?(left|right)(?:\s+(?:end|side|tip|edge))?)?`)
    ?? p.take(rx`(${L})\s+from\s+(?:the\s+)?(left|right)(?:\s+(?:end|side|tip|edge))?`);
  if (!reach) return { places: [], fromRight: false };
  const fromRight = reach[2] === 'right';
  const places = reach[1].split('|').map(token => (fromRight ? length - p.mm(token) : p.mm(token)));
  return { places: places.sort((a, b) => a - b), fromRight };
}

/** How many times, how far apart, and where round the tube. Adds to `set`. */
function takeRepeat(p, set, shape) {
  const pitch = p.length(rx`\b(?:every|spac(?:ed|ing)|pitch(?:ed)?)\s*(?:of|at|by|is)?\s*(${L})(?:\s*apart)?`, rx`(${L})\s*(?:apart|spacing|pitch|cent(?:er|re)s)\b`);
  if (pitch) set.pitch = pitch;
  const around = p.take(/(?:(?<![@#\d.])(\d{1,2})\s+)?(?:(?:equally|evenly)\s+)?(?:spaced\s+)?(?:all\s+)?(?:\baround|\bround the)(?:\s+(?:the\s+)?(?:tube|pipe|circumference))?/);
  if (around) {
    set.around = Number(around[1] ?? set.count ?? 2);
    if (!around[1]) delete set.count;
  }
  if (p.take(/\bthrough both (?:sides|walls)|\bboth (?:sides|walls)|\b(?:right |all the way )?through\b/)) set.around = 2;
  const face = p.take(/\b(top|bottom|underside|back|rear|front)(?:\s+(?:face|side))?\b/)?.[1];
  if (face && shape === 'round') set.at = FACE_ANGLE[face];
  else if (face) set.face = FACE_NAME[face] ?? face;
}

/** Angles mean different things to different openings. Adds to `set`. */
function takeTurn(p, set, type) {
  const turned = p.take(rx`\b(?:turned|rotated|tilted|leaning)\s*(?:by|to|at)?\s*@(${N})`);
  if (turned) set[{ branch: 'angle', hole: 'at' }[type] ?? 'turn'] = Number(turned[1]);
  if (type === 'slot' && p.take(/\b(?:cross ?ways?|crosswise|across|sideways)\b/)) set.turn = 90;
  const angle = p.take(rx`@(${N})`);
  if (angle) set[type === 'branch' ? 'angle' : 'at'] = Number(angle[1]);
}

/** Whatever numbers are left are the size. Adds to `set`. */
function takeSize(p, set, type, noun) {
  if (type === 'polygon') set.sides = SIDES[noun[1]];
  const corner = p.length(rx`\b(?:corners?(?: radius)?|radius)\s*(?:of)?\s*(${L})`, rx`(${L})\s*(?:corners?(?: radius)?|radius)\b`);
  if (corner !== undefined) set.corner = corner;
  if (type !== 'slot' && type !== 'rect') {
    set.size = p.length(rx`\bdia(?:meter)?\s*(?:of|to)?\s*(${L})`, rx`([#~]${N})`, rx`(${L})`);
    return;
  }
  const pair = p.take(rx`(${L})\s*x\s*(${L})`);
  if (pair) [set.length, set.width] = [p.mm(pair[1]), p.mm(pair[2])];
  set.length = p.length(rx`(${L})\s*long\b`, rx`\blength\s*(?:of|to)?\s*(${L})`) ?? set.length;
  set.width = p.length(rx`(${L})\s*wide\b`, rx`\bwidth\s*(?:of|to)?\s*(${L})`) ?? set.width;
  if (/square/.test(noun[0]) && !set.length) {
    set.length = p.length(rx`(${L})`);
    set.width = set.length;
  }
}

const given = set => Object.fromEntries(Object.entries(set).filter(([, value]) => value !== undefined));

/** One operation per opening, or a single repeated one when the places are evenly spaced. */
function addAt(type, set, places) {
  if (places.length < 2) return [{ op: 'add', type, set }];
  const step = places[1] - places[0];
  const even = places.every((x, i) => Math.abs(x - places[0] - i * step) < 0.01);
  if (even) return [{ op: 'add', type, set: { ...set, x: places[0], count: places.length, pitch: step } }];
  return places.map(x => ({ op: 'add', type, set: { ...set, x, count: 1 } }));
}

function matchesPlace(o, places) {
  const count = Math.max(1, Math.round(o.count ?? 1));
  const pitch = o.pitch ?? 0;
  return places.some(px => {
    for (let i = 0; i < count; i++) {
      if (Math.abs((o.x + i * pitch) - px) <= 1.5) return true;
    }
    return false;
  });
}

function readOpening(p, job, removing) {
  const [type, pattern] = OPENINGS.find(([, noun]) => p.has(noun));
  const noun = p.text.match(pattern);
  const same = job.openings.filter(o => o.type === type || (type === 'hole' && /opening/.test(noun[0])));
  if (removing) {
    p.take(pattern);
    p.take(/\bevery\b/);
    const { places } = takePlaces(p, job.tube.length, false);
    const targets = places.length ? same.filter(o => matchesPlace(o, places)) : same;
    return targets.map(o => ({ op: 'remove', target: o.id }));
  }

  const moving = p.has(/\b(?:move|shift)\b/);
  const editing = same.length > 0 && (moving || p.has(/\b(?:make|change|set|resize)\b.*\b(?:the|all|those|these)\b/));
  const { length, shape } = job.tube;
  const set = { count: takeCount(p, noun) };
  p.take(pattern);
  const { places, fromRight } = takePlaces(p, length, moving);
  takeRepeat(p, set, shape);
  takeTurn(p, set, type);

  const run = ((set.count ?? 1) - 1) * (set.pitch ?? 0);
  if (p.take(/\b(?:middle|cent(?:er|re)(?:ed|d)?)\b/)) set.x = length / 2 - run / 2;
  if (p.take(/\b(?:evenly|equally)\s*(?:spaced)?\b|\bspaced (?:evenly|equally)\b/) && set.count > 1 && !set.pitch) {
    set.pitch = length / (set.count + 1);
    set.x = set.pitch;
  }
  takeSize(p, set, type, noun);

  let targets = same;
  let usedPlaceAsFilter = false;
  if (editing && !moving && places.length > 0) {
    const matched = same.filter(o => matchesPlace(o, places));
    if (matched.length) {
      targets = matched;
      usedPlaceAsFilter = true;
    }
  }
  if (places.length === 1 && !usedPlaceAsFilter) set.x = fromRight ? places[0] - run : places[0];

  const values = given(set);
  return editing ? targets.map(o => ({ op: 'change', target: o.id, set: values })) : addAt(type, values, places);
}

function readEnd(p, removing) {
  const both = p.take(/\bboth(?: the)?(?: (?:ends?|sides?))?\b|\beach end\b|\b(?:2|the) ends\b/);
  const one = both ? null : p.take(/\b(left|right)(?:[- ]hand)?(?: (?:end|side))?\b/);
  const sides = both ? ['left', 'right'] : [one?.[1] ?? 'right'];
  const set = {};

  const turn = p.take(rx`\b(?:long (?:side|point|edge)|turned|rotated)\s*(?:at|to|on)?\s*(?:the\s+)?(?:@(${N})|(top|bottom|front|back))`);
  if (turn) set.turn = turn[1] ? Number(turn[1]) : FACE_ANGLE[turn[2]];
  const angle = p.take(rx`@(${N})`);
  if (angle) set.angle = Number(angle[1]);

  const saddle = p.take(/\b(?:saddles?|cop(?:ed?|ing)|notch(?:ed)?|fish-?\s?mouth(?:ed)?)(?: (?:cut|joint))?\b/);
  const miter = p.take(/\b(?:mit(?:er|re)(?:ed|d|s)?|bevel(?:led|ed)?|angled?)(?: cut)?\b/);
  if (removing || p.take(/\b(?:straight|square)(?: (?:cut|off|across))?\b/)) set.type = 'straight';
  else if (p.take(/\b(?:uncut|not cut|leave|don'?t cut)\b/)) set.type = 'none';
  else if (saddle) {
    set.type = 'saddle';
    const mate = p.length(rx`(${L})(?:\s*(?:dia|od|tube|pipe|header|post|rail)\b)*`);
    if (mate) set.mate = mate;
    p.take(/\b(?:onto|against|over|fits?|fitting)\b/);
  } else {
    // "left end 45" with no unit can only be an angle.
    const plain = set.angle === undefined && p.take(rx`(?<![@#\d.])(${N})`);
    if (plain) set.angle = Number(plain[1]);
    if (miter || set.angle !== undefined) set.type = 'miter';
  }
  return set.type ? sides.map(target => ({ op: 'end', target, set })) : [];
}

/** Sizes joined by x: section first, then wall, then length. */
function chainSizes([a, b, c, d], named) {
  const shape = named ?? (a === b ? 'square' : b <= 12 && b < a / 3 ? 'round' : 'rect');
  if (shape === 'round') return { shape, od: a, wall: b, length: c };
  if (shape === 'square' && a !== b) return { shape, width: a, wall: b, length: c };
  return { shape, width: a, height: b, wall: c, length: d };
}

/** A single size, which is a diameter or a width depending on the tube. */
function oneSize(p, named, current, isPipe) {
  const m = p.take(rx`\b(?:dia(?:meter)?|od)\s*(?:of|to|is)?\s*(${L})`)
    ?? p.take(rx`(${L})\s*(?:dia(?:meter)?|od)\b`);
  const across = Boolean(m);
  const tok = m?.[1] ?? p.take(rx`(${L})`)?.[1];
  if (!tok) return {};
  const size = p.mm(tok);
  const shape = named ?? (across || isPipe ? 'round' : current);
  if (shape !== 'round') return { width: size };
  // Apply nominal pipe mapping only for inch (~) or unitless nominal pipe sizes, not explicit metric (#).
  const nominal = isPipe && !tok.startsWith('#')
    ? (PIPE[Math.round((size / 25.4) * 100) / 100] ?? (!tok.startsWith('~') ? PIPE[Number(tok)] : undefined))
    : undefined;
  return { shape, od: nominal || size };
}

function readTube(p, { tube }) {
  const isPipe = p.has(/\bpipes?\b/);
  const word = p.take(/\b(round|square|rectangular|rectangle|box)\b/)?.[1];
  const named = word && ({ round: 'round', square: 'square' }[word] ?? 'rect');
  const metal = p.take(/\b(?:stainless|inox|alumini?um|mild|carbon)(?:\s+steel)?\b|\bsteel\b/)?.[0];
  const material = metal && (/stain|inox/.test(metal) ? 'stainless' : /alum/.test(metal) ? 'aluminium' : 'mild');

  const chain = p.take(rx`(?:\bdia\s*)?(${L}(?:\s*x\s*${L}){1,3})`);
  const change = p.take(rx`(${L})\s*(longer|shorter)`);
  const changed = change && tube.length + (change[2] === 'longer' ? 1 : -1) * p.mm(change[1]);
  const length = changed ?? p.length(rx`(${L})\s*(?:long|in length|length)\b`, rx`\b(?:length|long)\s*(?:of|to|is)?\s*(${L})`);
  const wall = p.length(rx`\bwall(?: thickness)?\s*(?:of|to|is)?\s*(${L})`, rx`(${L})\s*(?:thick\s*)?wall\b`, rx`(${L})\s*thick\b`);
  const size = chain ? chainSizes(chain[1].split(/\s*x\s*/).map(t => p.mm(t)), named) : oneSize(p, named, tube.shape, isPipe);
  const set = given({ shape: named, material, length, wall, ...given(size) });
  return Object.keys(set).length ? [{ op: 'tube', set }] : [];
}

function readProcess(p) {
  const set = {
    feed: p.length(rx`\bfeed(?:\s?rate)?\s*(?:of|to|is|at)?\s*(${L})(?:\s*(?:/|per)\s*min(?:ute)?)?`),
    kerf: p.length(rx`\bkerf(?: width)?\s*(?:of|to|is)?\s*(${L})`),
  };
  const delay = p.take(rx`\bpierce(?: delay| time)?\s*(?:of|to|is|for)?\s*(${N})\s*(?:s|sec\w*)?\b`);
  if (delay) set.pierceDelay = Number(delay[1]);
  const values = given(set);
  return Object.keys(values).length ? [{ op: 'process', set: values }] : [];
}

/** Returns the operations found and the words that were not understood. */
export function readRequest(text, job, units = 'mm') {
  const ops = [];
  const missed = [];
  for (const part of split(normalise(text, units))) {
    const p = new Phrase(part, units);
    const removing = Boolean(p.take(REMOVE));
    if (p.has(ABOUT_OPENING)) ops.push(...readOpening(p, job, removing));
    else if (p.has(ABOUT_PROCESS)) ops.push(...readProcess(p));
    else if (p.has(ABOUT_END)) ops.push(...readEnd(p, removing));
    else ops.push(...readTube(p, job));
    const left = p.leftover();
    if (left) missed.push(left);
  }
  if (!ops.length && !missed.length) missed.push(text.trim());
  return { ops, missed };
}
