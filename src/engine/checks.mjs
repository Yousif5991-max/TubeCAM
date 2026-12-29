/** Deterministic 5-axis fiber-laser & Starfire checks, reported in plain words. */

import { openingMinWidth } from './shapes.mjs';
import { wrapS } from './profile.mjs';
import { CONTROLLERS } from './gcode.mjs';
import {
  BEVEL_MODES,
  STARFIRE_DWELL_MODES,
  STARFIRE_END_CODES,
  STARFIRE_FEED_MODES,
  STARFIRE_MODELS,
  STARFIRE_SENSING_MODES,
} from './defaults.mjs';
import { MAX_TOTAL_CUTS, processLimit } from './limits.mjs';
import { ASSIST_GASES, wallInMaterialRange } from './materials.mjs';
import { resolveLaserCodes } from './safety.mjs';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

const CUT_ERRORS = {
  'wider-than-tube': 'This opening is wider than the tube. Make it narrower, or measure its width around the curve.',
  'mate-too-narrow': 'The mating tube is narrower than this one, so the saddle cannot close. Use a larger mating tube or a smaller offset.',
  'smaller-than-kerf': 'This opening is about as small as the laser kerf. Make it larger.',
  'kerf-collapse': 'Kerf offset collapses or inverts this opening. Make it larger or reduce kerf.',
  'invalid-opening': 'This opening has invalid dimensions.',
};

function boxOf(profile, cut) {
  const pts = cut.path ?? cut.contour;
  const ds = pts.map(p => wrapS(profile, p.s - cut.centre.s));
  const xs = pts.map(p => p.x);
  return { s: cut.centre.s, half: Math.max(...ds.map(Math.abs)), x0: Math.min(...xs), x1: Math.max(...xs) };
}

export function runChecks({ job, machine, process, profile, ends, cuts, steps }, len) {
  const out = [];
  const seen = new Set();
  const add = (level, source, text, code = '') => {
    const key = code ? `${source}#${code}` : `${source}|${text}`;
    if (!seen.has(key)) out.push({ level, source, text, ...(code ? { code } : {}) });
    seen.add(key);
  };

  for (const cut of cuts) if (cut.error) add('error', cut.source, CUT_ERRORS[cut.error] ?? cut.error, cut.error);

  // Starfire-only controller & rotary axis validation
  const post = machine?.controller && Object.hasOwn(CONTROLLERS, machine.controller) ? CONTROLLERS[machine.controller] : null;
  if (!post) {
    add('error', 'machine', `Only Starfire CNC is supported (got "${machine?.controller}").`, 'invalid-controller');
  } else if (!post.allowedRotaries.includes(machine.rotaryWord)) {
    add('error', 'machine', `Starfire 5-axis rotary axis must be ${post.allowedRotaries.join(' or ')} (not ${machine.rotaryWord}).`, 'invalid-rotary-word');
  }

  // Custom laser / capacitive height / assist gas M-code safety validation
  for (const e of resolveLaserCodes(machine).errors) {
    add('error', e.source, e.text, e.code);
  }

  // Starfire controller config validation
  if (machine.controller === 'starfire' && machine.starfire) {
    const sf = machine.starfire;
    if (sf.model !== undefined && !STARFIRE_MODELS.includes(sf.model)) {
      add('error', 'machine', `Unsupported Starfire controller model "${sf.model}".`, 'invalid-starfire-model');
    }
    if (sf.feedMode !== undefined && !STARFIRE_FEED_MODES.includes(sf.feedMode)) {
      add('error', 'machine', `Invalid Starfire feed mode "${sf.feedMode}" (expected G94 or G93).`, 'invalid-starfire-feed');
    }
    if (sf.dwellMode !== undefined && !STARFIRE_DWELL_MODES.includes(sf.dwellMode)) {
      add('error', 'machine', `Invalid Starfire dwell mode "${sf.dwellMode}" (expected G04P, G04X, or internal).`, 'invalid-starfire-dwell');
    }
    if (sf.endCode !== undefined && !STARFIRE_END_CODES.includes(sf.endCode)) {
      add('error', 'machine', `Invalid Starfire end code "${sf.endCode}" (expected M30 or M02).`, 'invalid-starfire-end');
    }
    if (sf.lineNumbers !== undefined && typeof sf.lineNumbers !== 'boolean') {
      add('error', 'machine', 'Starfire line numbers setting must be true or false.', 'invalid-starfire-linenumbers');
    }
    if (sf.kerfCancel !== undefined && typeof sf.kerfCancel !== 'boolean') {
      add('error', 'machine', 'Starfire kerf cancel setting must be true or false.', 'invalid-starfire-kerfcancel');
    }
    if (sf.g17 !== undefined && typeof sf.g17 !== 'boolean') {
      add('error', 'machine', 'Starfire G17 plane setting must be true or false.', 'invalid-starfire-g17');
    }
  }

  // 5-axis bevel config validation
  const bevelMode = machine.bevelMode ?? 'vertical';
  if (!BEVEL_MODES.includes(bevelMode)) {
    add('error', 'machine', `Invalid bevel mode "${bevelMode}" (expected vertical or normal).`, 'invalid-bevel-mode');
  }
  const bevelLimit = machine.bevelLimit ?? 45;
  if (!Number.isFinite(bevelLimit) || bevelLimit < 0 || bevelLimit > 60) {
    add('error', 'machine', 'B-axis bevel limit must be between 0\u00b0 and 60\u00b0.', 'invalid-bevel-limit');
  }

  // Fiber-laser process range checks
  const [feedMin, feedMax] = processLimit('feed');
  if (!Number.isFinite(process.feed) || process.feed < feedMin || process.feed > feedMax) {
    add('error', 'tube', `Cut feed (${process.feed} mm/min) is outside allowed range (${feedMin}\u2013${feedMax} mm/min).`, 'invalid-feed');
  }
  const [kerfMin, kerfMax] = processLimit('kerf');
  if (!Number.isFinite(process.kerf) || process.kerf < kerfMin || process.kerf > kerfMax) {
    add('error', 'tube', `Laser kerf (${process.kerf} mm) is outside allowed range (${kerfMin}\u2013${kerfMax} mm).`, 'invalid-kerf');
  }
  const [delayMin, delayMax] = processLimit('pierceDelay');
  if (!Number.isFinite(process.pierceDelay) || process.pierceDelay < delayMin || process.pierceDelay > delayMax) {
    add('error', 'tube', `Pierce delay (${process.pierceDelay} s) is outside allowed range (${delayMin}\u2013${delayMax} s).`, 'invalid-pierce-delay');
  }
  const [pwrMin, pwrMax] = processLimit('laserPower');
  if (process.laserPower !== undefined && (!Number.isFinite(process.laserPower) || process.laserPower < pwrMin || process.laserPower > pwrMax)) {
    add('error', 'tube', `Laser power (${process.laserPower}%) is outside allowed range (${pwrMin}\u2013${pwrMax}%).`, 'invalid-laser-power');
  }
  if (process.assistGas !== undefined && !ASSIST_GASES.includes(process.assistGas)) {
    add('error', 'tube', `Unsupported assist gas "${process.assistGas}" (use N2, O2, or Air).`, 'invalid-assist-gas');
  }
  const [gasMin, gasMax] = processLimit('gasPressureBar');
  if (process.gasPressureBar !== undefined && (!Number.isFinite(process.gasPressureBar) || process.gasPressureBar < gasMin || process.gasPressureBar > gasMax)) {
    add('error', 'tube', `Gas pressure (${process.gasPressureBar} bar) is outside allowed range (${gasMin}\u2013${gasMax} bar).`, 'invalid-gas-pressure');
  }
  const [focMin, focMax] = processLimit('focusMm');
  if (process.focusMm !== undefined && (!Number.isFinite(process.focusMm) || process.focusMm < focMin || process.focusMm > focMax)) {
    add('error', 'tube', `Focus position (${process.focusMm} mm) is outside allowed range (${focMin}\u2013${focMax} mm).`, 'invalid-focus');
  }

  // Machine rapid & head feed checks
  if (!Number.isFinite(machine.travelX) || machine.travelX <= 0) {
    add('error', 'machine', 'X travel must be a positive number.', 'invalid-travel-x');
  }
  if (machine.travelY !== undefined && (!Number.isFinite(machine.travelY) || machine.travelY <= 0)) {
    add('error', 'machine', 'Y travel must be a positive number.', 'invalid-travel-y');
  }
  if (!Number.isFinite(machine.rapidX) || machine.rapidX <= 0) {
    add('error', 'machine', 'X rapid speed must be a positive number.', 'invalid-rapid-x');
  }
  if (!Number.isFinite(machine.rapidA) || machine.rapidA <= 0) {
    add('error', 'machine', 'Rotary rapid speed must be a positive number.', 'invalid-rapid-a');
  }
  if (machine.rapidB !== undefined && (!Number.isFinite(machine.rapidB) || machine.rapidB <= 0)) {
    add('error', 'machine', 'B bevel rapid speed must be a positive number.', 'invalid-rapid-b');
  }
  if (!Number.isFinite(machine.rapidZ) || machine.rapidZ <= 0) {
    add('error', 'machine', 'Z rapid speed must be a positive number.', 'invalid-rapid-z');
  }

  // Laser head height & sensing cross-checks
  const { head } = machine;
  if (head.sensingMode !== undefined && !STARFIRE_SENSING_MODES.includes(head.sensingMode)) {
    add('error', 'head', `Invalid height sensing mode "${head.sensingMode}".`, 'invalid-sensing-mode');
  }
  if (!Number.isFinite(head.plungeFeed) || head.plungeFeed <= 0) {
    add('error', 'head', 'Pierce to cut speed (plunge feed) must be a positive number.', 'invalid-plunge-feed');
  }
  const externalProbe = Boolean(head.touchOff && head.sensingMode !== 'internal');
  if (externalProbe && (!Number.isFinite(head.probeFeed) || head.probeFeed <= 0)) {
    add('error', 'head', 'Surface seek speed must be a positive number.', 'invalid-probe-feed');
  }
  if (externalProbe && (!Number.isFinite(head.probeDistance) || head.probeDistance <= 0)) {
    add('error', 'head', 'Search distance must be a positive number.', 'invalid-probe-distance');
  }
  if (head.pierceHeight < head.cutHeight) {
    add('error', 'head', `Pierce height (${len(head.pierceHeight)}) must be at least cut height (${len(head.cutHeight)}).`, 'pierce-below-cut');
  }
  if (head.clearance <= head.pierceHeight) {
    add('error', 'head', `Clearance (${len(head.clearance)}) must be greater than pierce height (${len(head.pierceHeight)}).`, 'clearance-too-low');
  }

  const { tube } = job;
  const reach = tube.length + 2 * machine.leadIn;
  if (Number.isFinite(machine.travelX) && reach > machine.travelX) {
    add('error', 'tube', `Part needs ${len(reach)} of X travel and the machine has ${len(machine.travelX)}.`, 'x-travel-reach');
  }
  let xMin = Infinity;
  let xMax = -Infinity;
  let maxB = 0;
  let worstBevelSource = null;
  for (const cut of cuts) {
    if (cut.error || !cut.positions) continue;
    for (const p of cut.positions) {
      if (Number.isFinite(p.x)) {
        if (p.x < xMin) xMin = p.x;
        if (p.x > xMax) xMax = p.x;
      }
      const absB = Math.abs(p.b ?? 0);
      if (absB > maxB) {
        maxB = absB;
        worstBevelSource = cut.source;
      }
    }
  }
  if (xMin <= xMax && Number.isFinite(machine.travelX) && xMax - xMin > machine.travelX) {
    add('error', 'tube', `Cut path X span (${len(xMax - xMin)}) exceeds machine X travel (${len(machine.travelX)}).`, 'x-travel-span');
  }
  if (Number.isFinite(bevelLimit) && maxB > bevelLimit + 1e-6) {
    add('error', worstBevelSource ?? 'machine', `B-axis bevel reaches ${Math.round(maxB)}\u00b0, exceeding the \u00b1${bevelLimit}\u00b0 head limit.`, 'bevel-limit-exceeded');
  }
  if (ends.left.depth.max + ends.right.depth.max > tube.length) {
    add('error', 'tube', 'The two end cuts cross each other. Make the tube longer.', 'end-cuts-overlap');
  }

  // Total cuts cap
  const tooManyCuts = cuts.length > MAX_TOTAL_CUTS;
  if (tooManyCuts) {
    add('error', 'tube', `Too many cuts (${cuts.length}); maximum allowed is ${MAX_TOTAL_CUTS}.`, 'too-many-cuts');
  }

  // Chuck keep-out validation (including nozzle tilt envelope when B != 0)
  const keepOut = machine.chuckKeepOut ?? 0;
  const headRadius = Number.isFinite(machine.headRadius) ? machine.headRadius : 20;
  if (keepOut > 0) {
    const chuckLeft = machine.chuck !== 'right';
    for (const cut of cuts) {
      if (cut.error) continue;
      const pts = cut.positions ?? cut.path ?? cut.contour ?? [];
      const hits = chuckLeft
        ? pts.some(p => (p.x - headRadius * Math.sin(Math.abs(p.b ?? 0) * RAD)) < keepOut)
        : pts.some(p => (p.x + headRadius * Math.sin(Math.abs(p.b ?? 0) * RAD)) > tube.length - keepOut);
      if (hits) {
        add('error', cut.source, `Enters the ${len(keepOut)} chuck keep-out zone (including head bevel clearance).`, 'chuck-keepout');
      }
    }
  }

  // Rotary travel limit validation
  const rotaryLimit = machine.rotaryLimit ?? 0;
  if (rotaryLimit > 0) {
    let maxA = 0;
    for (const cut of cuts) {
      if (cut.error || !cut.positions) continue;
      for (const p of cut.positions) maxA = Math.max(maxA, Math.abs(p.a));
    }
    if (maxA > rotaryLimit) {
      add('error', 'machine', `Rotary travel reaches ${Math.round(maxA)}\u00b0, exceeding the ${rotaryLimit}\u00b0 limit.`, 'rotary-limit');
    }
  }

  // Dynamic probe distance check
  if (externalProbe && steps?.length) {
    let maxRequired = 0;
    for (const step of steps) {
      if (step.type === 'probe' && step.requiredProbe) {
        maxRequired = Math.max(maxRequired, step.requiredProbe);
      }
    }
    if (maxRequired > head.probeDistance) {
      add('warn', 'head', `Search distance (${len(head.probeDistance)}) is shorter than the ${len(maxRequired)} needed to reach the lowest face; G-code automatically extends probe travel.`, 'probe-extended');
    }
  }

  // Stock allowance note when end-cut lead-ins extend outside [0, length]
  let extraLeft = 0;
  let extraRight = 0;
  for (const cut of cuts) {
    if (cut.error || cut.kind !== 'end' || !cut.path) continue;
    for (const p of cut.path) {
      if (p.x < 0) extraLeft = Math.max(extraLeft, -p.x);
      if (p.x > tube.length) extraRight = Math.max(extraRight, p.x - tube.length);
    }
  }
  if (extraLeft > 0.1 || extraRight > 0.1) {
    const sides = [];
    if (extraLeft > 0.1) sides.push(`${len(Math.ceil(extraLeft))} on the left`);
    if (extraRight > 0.1) sides.push(`${len(Math.ceil(extraRight))} on the right`);
    add('info', 'tube', `End-cut lead-in extends into scrap; leave at least ${sides.join(' and ')} of extra stock.`, 'stock-allowance');
  }

  // Opening bounds, end-cut collision, and pairwise overlap checks
  const openings = cuts.filter(c => c.kind === 'opening' && !c.error);
  const boxes = openings.map(cut => boxOf(profile, cut));
  openings.forEach((cut, i) => {
    const pts = cut.path ?? cut.contour;
    if (pts.some(p => p.x < 0 || p.x > tube.length)) {
      add('error', cut.source, 'Extends outside the tube length.', 'opening-out-of-bounds');
    }
    for (const side of ['left', 'right']) {
      const inside = side === 'left' ? 1 : -1;
      const gap = Math.min(...pts.map(p => inside * (p.x - ends[side].at(p.s))));
      if (gap < process.kerf) add('error', cut.source, `Runs into the ${side} end cut.`, `end-collision-${side}`);
    }
    if (!tooManyCuts) {
      for (let k = i + 1; k < openings.length; k++) {
        const a = boxes[i];
        const b = boxes[k];
        const apart = Math.abs(wrapS(profile, a.s - b.s)) >= a.half + b.half || a.x0 >= b.x1 || b.x0 >= a.x1;
        if (!apart) add('error', cut.source, 'Overlaps another opening.', 'opening-overlap');
      }
    }
  });

  // Opening quality & geometry warnings
  for (const opening of job.openings) {
    if (opening.type === 'slot' && opening.length < opening.width) {
      add('warn', opening.id, 'Slot length is shorter than its width. Swap length and width or rotate it 90\u00b0.', 'slot-short');
    }
    if (opening.type === 'branch' && profile.kind === 'rect') {
      add('warn', opening.id, 'Branch hole intersection assumes a flat face on rectangular tube; verify fit near corners.', 'branch-rect');
    }
    const narrow = openingMinWidth(opening);
    if (narrow > process.kerf * 1.2 && narrow < tube.wall * 0.8) {
      add('warn', opening.id, `Under 0.8 times the ${len(tube.wall)} wall. Use slower pulse cutting or confirm pierce quality on scrap.`, 'small-laser-feature');
    }
  }

  // Material wall-thickness table range warning
  const wallRange = wallInMaterialRange(tube, process.laserPowerKw ?? machine.laserPowerKw);
  if (!wallRange.inRange) {
    add('warn', 'tube', `Wall thickness (${len(tube.wall)}) is outside the ${wallRange.materialName} cut table (${len(wallRange.min)}\u2013${len(wallRange.max)}). Check your cut chart.`, 'wall-out-of-range');
  }

  // Aluminium/stainless oxygen warning
  if ((tube.material === 'stainless' || tube.material === 'aluminium') && process.assistGas === 'O2') {
    add('warn', 'tube', `Oxygen assist gas on ${tube.material} causes oxide dross and exothermic burn; N2 is normally recommended.`, 'gas-material-mismatch');
  }

  // Rectangular tube corner bevel notice
  if (profile.kind === 'rect') {
    let worst = 0;
    for (const cut of cuts) {
      for (const p of cut.contour ?? []) {
        worst = Math.max(worst, Math.abs(profile.at(p.s).heading - profile.polar(p.s).phi) * DEG);
      }
    }
    if (worst > 45) {
      add('warn', 'tube', `Edges lean up to ${Math.round(worst)}\u00b0 near rectangular corners; verify clearance and bevel mode.`, 'rect-bevel');
    } else if (worst > 10) {
      add('info', 'tube', `Edges lean up to ${Math.round(worst)}\u00b0 near rectangular corners.`, 'rect-bevel-info');
    }
  }

  const rank = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
