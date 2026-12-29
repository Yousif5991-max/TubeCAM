/**
 * Deterministic 5-axis fiber-laser safety validation and dry-run interpreter
 * for Starfire CNC controllers.
 *
 * Enforces geometry, axis limits, chuck tilt clearance, feed/kerf/power/gas
 * bounds, laser/height-follower/assist-gas M-code pairing, and full 5-axis
 * (X, Y, Z, A/C, B) dry-run simulation before G-code can be copied or saved.
 */

import {
  BEVEL_MODES,
  CONTROLLERS,
  MACHINE_KINEMATICS,
  STARFIRE_DWELL_MODES,
  STARFIRE_END_CODES,
  STARFIRE_FEED_MODES,
  STARFIRE_MODELS,
  STARFIRE_SENSING_MODES,
} from './defaults.mjs';
import { processLimit } from './limits.mjs';
import { ASSIST_GASES } from './materials.mjs';

const RAD = Math.PI / 180;
const hasControlOrNonAscii = value => {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return true;
  }
  return false;
};
const FORBIDDEN_MCODE_CHAR_RE = /[;()]/;
const SAFE_MCODE_RE = /^M(?!0?2\b|30\b)\d+(?:\s+(?:\$\d+|[PQRS]-?\d+(?:\.\d+)?))*$/i;
const NON_ASCII_RE = /[^\x20-\x7e]/;
const NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

export class GcodeSafetyError extends Error {
  constructor(errors, message) {
    const list = Array.isArray(errors) ? errors : [];
    const summary = message || list.map(e => e.text).filter(Boolean).join('; ') || 'G-code safety validation failed.';
    super(summary);
    this.name = 'GcodeSafetyError';
    this.errors = list;
  }
}

const err = (code, source, text) => ({ code, level: 'error', source, text });
const warn = (code, source, text) => ({ code, level: 'warn', source, text });

function lineText(raw) {
  return typeof raw === 'string' ? raw : raw?.text ?? '';
}

function stripGcodeLine(raw) {
  return lineText(raw).replace(/\([^)]*\)/g, '').replace(/^\s*N\d+\s+/i, '').trim();
}

/** Canonical validation key for safe M-codes (reads laser fields with legacy torch/thc fallback). */
export function resolveLaserCodes(machine) {
  const errors = [];
  const pickRaw = (key, legacy) => (
    machine?.[key] !== undefined && machine?.[key] !== '' ? machine[key] : (machine?.[legacy] !== undefined ? machine[legacy] : machine?.[key])
  );
  const rawLaserOn = pickRaw('laserOn', 'torchOn');
  const rawLaserOff = pickRaw('laserOff', 'torchOff');
  const rawHeightOn = pickRaw('heightOn', 'thcOn');
  const rawHeightOff = pickRaw('heightOff', 'thcOff');
  const rawGasOn = machine?.gasOn;
  const rawGasOff = machine?.gasOff;

  const rawFields = [
    ['laserOn', rawLaserOn],
    ['laserOff', rawLaserOff],
    ['heightOn', rawHeightOn],
    ['heightOff', rawHeightOff],
    ['gasOn', rawGasOn],
    ['gasOff', rawGasOff],
  ];
  for (const [field, value] of rawFields) {
    if (value !== undefined && value !== null && typeof value !== 'string') {
      errors.push(err('invalid-mcode-type', 'machine', `Machine ${field} must be a string.`));
      continue;
    }
    if (typeof value === 'string') {
      if (hasControlOrNonAscii(value)) {
        errors.push(err('control-char-in-mcode', 'machine', `Machine ${field} contains invalid control or non-ASCII characters.`));
        continue;
      }
      if (FORBIDDEN_MCODE_CHAR_RE.test(value)) {
        errors.push(err('invalid-mcode-syntax', 'machine', `Machine ${field} contains forbidden characters (";" or parentheses).`));
        continue;
      }
      if ((field === 'laserOn' || field === 'laserOff') && value.length > 0 && !value.trim()) {
        errors.push(err(`empty-${field}`, 'machine', `Custom ${field} command cannot be whitespace.`));
        continue;
      }
      const trimmed = value.trim();
      if (trimmed && !SAFE_MCODE_RE.test(trimmed)) {
        errors.push(err('invalid-mcode-syntax', 'machine', `Custom ${field} ("${trimmed}") must be a single safe M-code (no G-codes, axis words, comments, or M02/M30).`));
      }
    }
  }

  const post = machine?.controller && Object.hasOwn(CONTROLLERS, machine.controller) ? CONTROLLERS[machine.controller] : null;
  const laserOn = (typeof rawLaserOn === 'string' && rawLaserOn.trim()) || post?.on || '';
  const laserOff = (typeof rawLaserOff === 'string' && rawLaserOff.trim()) || post?.off || '';
  const heightOn = typeof rawHeightOn === 'string' ? rawHeightOn.trim() : '';
  const heightOff = typeof rawHeightOff === 'string' ? rawHeightOff.trim() : '';
  const gasOn = typeof rawGasOn === 'string' ? rawGasOn.trim() : '';
  const gasOff = typeof rawGasOff === 'string' ? rawGasOff.trim() : '';

  if (!laserOn) errors.push(err('empty-laser-on', 'machine', 'Laser-on command is empty.'));
  if (!laserOff) errors.push(err('empty-laser-off', 'machine', 'Laser-off command is empty.'));
  if (Boolean(heightOn) !== Boolean(heightOff)) {
    errors.push(err('asymmetric-height-code', 'machine', 'Both capacitive height-follower ON and OFF commands must be configured together.'));
  }
  if (Boolean(gasOn) !== Boolean(gasOff)) {
    errors.push(err('asymmetric-gas-code', 'machine', 'Both assist-gas ON and OFF commands must be configured together.'));
  }

  const activeCodes = [
    ['laserOn', laserOn],
    ['laserOff', laserOff],
    ['heightOn', heightOn],
    ['heightOff', heightOff],
    ['gasOn', gasOn],
    ['gasOff', gasOff],
  ].filter(([, val]) => Boolean(val));

  for (let i = 0; i < activeCodes.length; i++) {
    for (let j = i + 1; j < activeCodes.length; j++) {
      const [nameA, valA] = activeCodes[i];
      const [nameB, valB] = activeCodes[j];
      if (valA.toUpperCase() === valB.toUpperCase()) {
        errors.push(err('duplicate-mcode', 'machine', `M-code conflict: ${nameA} and ${nameB} cannot both be "${valA}".`));
      }
    }
  }

  return { laserOn, laserOff, heightOn, heightOff, gasOn, gasOff, errors };
}

export const resolveTorchCodes = resolveLaserCodes;

export function validateMachineBounds(plan) {
  const errors = [];
  const warnings = [];
  const machine = plan?.machine;
  const tube = plan?.job?.tube;
  if (!plan || !machine || !tube) {
    errors.push(err('missing-plan', 'machine', 'Plan, machine, and tube configuration are required.'));
    return { ok: false, errors, warnings };
  }

  const post = machine.controller && Object.hasOwn(CONTROLLERS, machine.controller) ? CONTROLLERS[machine.controller] : null;
  if (machine.controller === 'fscut' && machine.starfire?.dwellMode === 'internal') {
    errors.push(err('invalid-fscut-dwell', 'machine', 'FSCUT / CypCut requires an explicit pierce dwell. Select G04 P or G04 X in Machine settings.'));
  }
  if (!post) {
    errors.push(err('invalid-controller', 'machine', `Unsupported controller (expected starfire or fscut, got "${machine.controller}").`));
  } else if (!post.allowedRotaries.includes(machine.rotaryWord)) {
    errors.push(err('invalid-rotary-word', 'machine', `Starfire 5-axis rotary axis must be ${post.allowedRotaries.join(' or ')} (not ${machine.rotaryWord}).`));
  }

  if (machine.controller === 'starfire' && machine.starfire) {
    const sf = machine.starfire;
    if (sf.model !== undefined && !STARFIRE_MODELS.includes(sf.model)) {
      errors.push(err('invalid-starfire-model', 'machine', `Unsupported Starfire controller model "${sf.model}".`));
    }
    if (sf.feedMode !== undefined && !STARFIRE_FEED_MODES.includes(sf.feedMode)) {
      errors.push(err('invalid-starfire-feed', 'machine', `Invalid Starfire feed mode "${sf.feedMode}" (expected G94 or G93).`));
    }
    if (sf.dwellMode !== undefined && !STARFIRE_DWELL_MODES.includes(sf.dwellMode)) {
      errors.push(err('invalid-starfire-dwell', 'machine', `Invalid Starfire dwell mode "${sf.dwellMode}" (expected G04P, G04X, or internal).`));
    }
    if (sf.endCode !== undefined && !STARFIRE_END_CODES.includes(sf.endCode)) {
      errors.push(err('invalid-starfire-end', 'machine', `Invalid Starfire end code "${sf.endCode}" (expected M30 or M02).`));
    }
    if (sf.lineNumbers !== undefined && typeof sf.lineNumbers !== 'boolean') {
      errors.push(err('invalid-starfire-linenumbers', 'machine', 'Starfire line numbers setting must be true or false.'));
    }
    if (sf.kerfCancel !== undefined && typeof sf.kerfCancel !== 'boolean') {
      errors.push(err('invalid-starfire-kerfcancel', 'machine', 'Starfire kerf cancel setting must be true or false.'));
    }
    if (sf.g17 !== undefined && typeof sf.g17 !== 'boolean') {
      errors.push(err('invalid-starfire-g17', 'machine', 'Starfire G17 plane setting must be true or false.'));
    }
  }

  const kinematics = machine.kinematics ?? '5-axis';
  if (!MACHINE_KINEMATICS.includes(kinematics)) {
    errors.push(err('invalid-kinematics', 'machine', `Invalid machine kinematics "${kinematics}" (expected 5-axis or 3-axis).`));
  }
  const bevelMode = machine.bevelMode ?? 'vertical';
  if (!BEVEL_MODES.includes(bevelMode)) {
    errors.push(err('invalid-bevel-mode', 'machine', `Invalid bevel mode "${bevelMode}" (expected vertical or normal).`));
  }
  if (kinematics === '3-axis' && bevelMode === 'normal') {
    errors.push(err('bevel-not-supported-3axis', 'machine', 'Normal B-axis bevel is not available in 3-axis (X/Y nozzle + rotary chuck) mode.'));
  }
  const bevelLimit = machine.bevelLimit ?? 45;
  if (!Number.isFinite(bevelLimit) || bevelLimit < 0 || bevelLimit > 60) {
    errors.push(err('invalid-bevel-limit', 'machine', 'B-axis bevel limit must be between 0\u00b0 and 60\u00b0.'));
  }

  const posMachine = ['travelX', 'rapidX', 'rapidA', 'rapidZ'];
  for (const key of posMachine) {
    if (!Number.isFinite(machine[key]) || machine[key] <= 0) {
      errors.push(err(`invalid-${key.toLowerCase()}`, 'machine', `Machine ${key} must be a positive finite number.`));
    }
  }
  if (machine.travelY !== undefined && (!Number.isFinite(machine.travelY) || machine.travelY <= 0)) {
    errors.push(err('invalid-travel-y', 'machine', 'Y travel must be a positive number.'));
  }
  if (machine.rapidB !== undefined && (!Number.isFinite(machine.rapidB) || machine.rapidB <= 0)) {
    errors.push(err('invalid-rapid-b', 'machine', 'B bevel rapid speed must be a positive number.'));
  }
  if (machine.safeZ !== null && machine.safeZ !== undefined && !Number.isFinite(machine.safeZ)) {
    errors.push(err('invalid-safe-z', 'machine', 'Machine safeZ must be null or a finite number.'));
  }

  for (const key of ['leadIn', 'overcut']) {
    if (!Number.isFinite(machine[key]) || machine[key] < 0) {
      errors.push(err('invalid-machine-param', 'machine', `Machine ${key} must be a finite non-negative number.`));
    }
  }
  for (const key of ['leadOut', 'chuckKeepOut', 'rotaryLimit', 'headRadius']) {
    const val = machine[key] ?? 0;
    if (!Number.isFinite(val) || val < 0) {
      errors.push(err('invalid-machine-param', 'machine', `Machine ${key} must be a finite non-negative number.`));
    }
  }

  const head = machine.head;
  if (!head || typeof head !== 'object') {
    errors.push(err('invalid-head-param', 'head', 'Laser head configuration is missing.'));
  } else {
    if (head.sensingMode !== undefined && !STARFIRE_SENSING_MODES.includes(head.sensingMode)) {
      errors.push(err('invalid-sensing-mode', 'head', `Invalid height sensing mode "${head.sensingMode}".`));
    }
    const externalProbe = Boolean(head.touchOff && head.sensingMode !== 'internal');
    if (externalProbe && (!Number.isFinite(head.probeFeed) || head.probeFeed <= 0)) {
      errors.push(err('invalid-probe-feed', 'head', 'Surface seek speed must be a positive number.'));
    }
    if (externalProbe && (!Number.isFinite(head.probeDistance) || head.probeDistance <= 0)) {
      errors.push(err('invalid-probe-distance', 'head', 'Search distance must be a positive number.'));
    }
    if (!Number.isFinite(head.plungeFeed) || head.plungeFeed <= 0) {
      errors.push(err('invalid-plunge-feed', 'head', 'Pierce to cut speed (plunge feed) must be a positive number.'));
    }
    if (!Number.isFinite(head.switchTravel) || head.switchTravel < 0) {
      errors.push(err('invalid-switch-travel', 'head', 'Head switchTravel must be a finite non-negative number.'));
    }
    if (Number.isFinite(head.pierceHeight) && Number.isFinite(head.cutHeight) && head.pierceHeight < head.cutHeight) {
      errors.push(err('pierce-below-cut', 'head', `Pierce height (${head.pierceHeight} mm) must be at least cut height (${head.cutHeight} mm).`));
    }
    if (Number.isFinite(head.clearance) && Number.isFinite(head.pierceHeight) && head.clearance <= head.pierceHeight) {
      errors.push(err('clearance-too-low', 'head', `Clearance (${head.clearance} mm) must be greater than pierce height (${head.pierceHeight} mm).`));
    }
  }

  if (!Number.isFinite(tube.length) || tube.length <= 0) {
    errors.push(err('invalid-tube', 'tube', 'Tube length must be a positive finite number.'));
  }
  if (Number.isFinite(tube.length) && Number.isFinite(machine.leadIn) && Number.isFinite(machine.travelX)) {
    const reach = tube.length + 2 * machine.leadIn;
    if (reach > machine.travelX) {
      errors.push(err('x-travel-reach', 'tube', `Part needs ${reach} mm of X travel and the machine has ${machine.travelX} mm.`));
    }
  }

  if (plan.ends?.left?.depth && plan.ends?.right?.depth) {
    if (plan.ends.left.depth.max + plan.ends.right.depth.max > tube.length) {
      errors.push(err('end-cuts-overlap', 'tube', 'The two end cuts cross each other. Make the tube longer.'));
    }
  }

  const cuts = plan.cuts ?? [];
  const steps = plan.steps ?? [];
  const process = plan.process ?? { kerf: 0 };
  const leadIn = Number.isFinite(machine.leadIn) ? machine.leadIn : 0;
  const leadOut = Number.isFinite(machine.leadOut) ? machine.leadOut : 0;
  const kerf = Number.isFinite(process.kerf) ? process.kerf : 0;
  const scrapAllowance = leadIn + leadOut + kerf + 0.1;
  const keepOut = machine.chuckKeepOut ?? 0;
  const headRadius = Number.isFinite(machine.headRadius) ? machine.headRadius : 20;
  const chuckLeft = machine.chuck !== 'right';
  const rotaryLimit = machine.rotaryLimit ?? 0;
  const halfY = (Number.isFinite(machine.travelY) ? machine.travelY : 150) / 2;

  let xMin = Infinity;
  let xMax = -Infinity;

  for (const cut of cuts) {
    if (cut.error) continue;
    const pts = cut.positions ?? [];
    const pathPts = cut.path ?? [];
    for (const p of pts) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.a) || !Number.isFinite(p.b ?? 0) || !Number.isFinite(p.y ?? 0)) {
        errors.push(err('non-finite-toolpath', cut.source, 'Toolpath contains non-finite 5-axis coordinates.'));
        continue;
      }
      if (p.x < xMin) xMin = p.x;
      if (p.x > xMax) xMax = p.x;
      if (Math.abs(p.y ?? 0) > halfY + 1e-6) {
        errors.push(err('y-travel-exceeded', cut.source, `Y offset (${p.y.toFixed(1)} mm) exceeds machine Y travel (+/-${halfY} mm).`));
      }
      if (Number.isFinite(bevelLimit) && Math.abs(p.b ?? 0) > bevelLimit + 1e-6) {
        errors.push(err('bevel-limit-exceeded', cut.source, `B-axis bevel reaches ${Math.round(Math.abs(p.b))}\u00b0, exceeding the \u00b1${bevelLimit}\u00b0 head limit.`));
      }
      if (rotaryLimit > 0 && Math.abs(p.a) > rotaryLimit + 1e-6) {
        errors.push(err('rotary-limit', 'machine', `Rotary travel reaches ${Math.round(Math.abs(p.a))}\u00b0, exceeding the ${rotaryLimit}\u00b0 limit.`));
      }
    }

    const boundPts = [...pts, ...pathPts];
    if (cut.kind === 'opening') {
      if (boundPts.some(p => p.x < -1e-6 || p.x > tube.length + 1e-6)) {
        errors.push(err('opening-out-of-bounds', cut.source, 'Extends outside the tube length.'));
      }
    } else if (cut.kind === 'end') {
      if (cut.source === 'left') {
        if (boundPts.some(p => p.x < -scrapAllowance || p.x > tube.length + 1e-6)) {
          errors.push(err('end-out-of-bounds', cut.source, 'Left end cut exceeds scrap/tube X bounds.'));
        }
      } else if (cut.source === 'right') {
        if (boundPts.some(p => p.x < -1e-6 || p.x > tube.length + scrapAllowance)) {
          errors.push(err('end-out-of-bounds', cut.source, 'Right end cut exceeds scrap/tube X bounds.'));
        }
      }
    }

    if (keepOut > 0) {
      const checkPts = [...pts, ...(cut.path ?? cut.contour ?? [])];
      const hits = chuckLeft
        ? checkPts.some(p => (p.x - headRadius * Math.sin(Math.abs(p.b ?? 0) * RAD)) < keepOut - 1e-6)
        : checkPts.some(p => (p.x + headRadius * Math.sin(Math.abs(p.b ?? 0) * RAD)) > tube.length - keepOut + 1e-6);
      if (hits) {
        errors.push(err('chuck-keepout', cut.source, `Enters the ${keepOut} mm chuck keep-out zone (including head bevel clearance).`));
      }
    }
  }

  for (const step of steps) {
    for (const pt of [step.from, step.to]) {
      if (!pt) continue;
      if (Number.isFinite(pt.x)) {
        if (pt.x < xMin) xMin = pt.x;
        if (pt.x > xMax) xMax = pt.x;
      }
      if (Number.isFinite(bevelLimit) && Number.isFinite(pt.b) && Math.abs(pt.b) > bevelLimit + 1e-6) {
        errors.push(err('bevel-limit-exceeded', 'machine', `Program step B-axis bevel exceeds \u00b1${bevelLimit}\u00b0 limit.`));
      }
      if (rotaryLimit > 0 && Number.isFinite(pt.a) && Math.abs(pt.a) > rotaryLimit + 1e-6) {
        errors.push(err('rotary-limit', 'machine', `Rotary travel exceeds the ${rotaryLimit}\u00b0 limit.`));
      }
    }
  }

  if (xMin <= xMax && Number.isFinite(machine.travelX) && xMax - xMin > machine.travelX + 1e-6) {
    errors.push(err('x-travel-span', 'tube', `Cut path X span (${(xMax - xMin).toFixed(1)} mm) exceeds machine X travel (${machine.travelX} mm).`));
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function validateFeedAndKerf(plan, { strict = false } = {}) {
  const errors = [];
  const warnings = [];
  const process = plan?.process;
  if (!process) {
    errors.push(err('missing-process', 'tube', 'Fiber laser process parameters are missing.'));
    return { ok: false, errors, warnings };
  }

  const [feedMin, feedMax] = processLimit('feed');
  if (!Number.isFinite(process.feed) || process.feed < feedMin || process.feed > feedMax) {
    errors.push(err('invalid-feed', 'tube', `Cut feed (${process.feed} mm/min) is outside allowed range (${feedMin}\u2013${feedMax} mm/min).`));
  }
  const [kerfMin, kerfMax] = processLimit('kerf');
  if (!Number.isFinite(process.kerf) || process.kerf < kerfMin || process.kerf > kerfMax) {
    errors.push(err('invalid-kerf', 'tube', `Laser kerf (${process.kerf} mm) is outside allowed range (${kerfMin}\u2013${kerfMax} mm).`));
  }
  const [delayMin, delayMax] = processLimit('pierceDelay');
  if (!Number.isFinite(process.pierceDelay) || process.pierceDelay < delayMin || process.pierceDelay > delayMax) {
    errors.push(err('invalid-pierce-delay', 'tube', `Pierce delay (${process.pierceDelay} s) is outside allowed range (${delayMin}\u2013${delayMax} s).`));
  }
  const [pwrMin, pwrMax] = processLimit('laserPower');
  if (process.laserPower !== undefined && (!Number.isFinite(process.laserPower) || process.laserPower < pwrMin || process.laserPower > pwrMax)) {
    errors.push(err('invalid-laser-power', 'tube', `Laser power (${process.laserPower}%) is outside allowed range (${pwrMin}\u2013${pwrMax}%).`));
  }
  if (process.assistGas !== undefined && !ASSIST_GASES.includes(process.assistGas)) {
    errors.push(err('invalid-assist-gas', 'tube', `Unsupported assist gas "${process.assistGas}" (use N2, O2, or Air).`));
  }
  const [gasMin, gasMax] = processLimit('gasPressureBar');
  if (process.gasPressureBar !== undefined && (!Number.isFinite(process.gasPressureBar) || process.gasPressureBar < gasMin || process.gasPressureBar > gasMax)) {
    errors.push(err('invalid-gas-pressure', 'tube', `Gas pressure (${process.gasPressureBar} bar) is outside allowed range (${gasMin}\u2013${gasMax} bar).`));
  }
  const [focMin, focMax] = processLimit('focusMm');
  if (process.focusMm !== undefined && (!Number.isFinite(process.focusMm) || process.focusMm < focMin || process.focusMm > focMax)) {
    errors.push(err('invalid-focus', 'tube', `Focus position (${process.focusMm} mm) is outside allowed range (${focMin}\u2013${focMax} mm).`));
  }

  const cuts = plan?.cuts ?? [];
  let validCuts = 0;
  for (const cut of cuts) {
    if (cut.error) {
      errors.push(err(cut.error, cut.source, `Cut failed geometry/kerf check: ${cut.error}.`));
    } else {
      validCuts++;
    }
  }

  if (strict && validCuts === 0) {
    errors.push(err('no-cuts', 'tube', 'There are no valid cuts to emit.'));
  }

  return { ok: errors.length === 0, errors, warnings };
}

/** Strict pairing verifier for laser shutter, capacitive height follower, and assist gas M-codes. */
export function validatePierceCutPairing(lines, machine, _process) {
  const errors = [];
  const warnings = [];
  const { laserOn, laserOff, heightOn, heightOff, gasOn, gasOff, errors: codeErrors } = resolveLaserCodes(machine);
  errors.push(...codeErrors);
  if (codeErrors.length > 0) {
    return { ok: false, errors, warnings };
  }

  const lOnU = laserOn.toUpperCase();
  const lOffU = laserOff.toUpperCase();
  const hOnU = heightOn.toUpperCase();
  const hOffU = heightOff.toUpperCase();
  const gOnU = gasOn.toUpperCase();
  const gOffU = gasOff.toUpperCase();

  const trackHeight = Boolean(heightOn && heightOff);
  const trackGas = Boolean(gasOn && gasOff);
  let seenInitialLaserOff = false;
  let seenRapidAxis = false;
  let laserActive = false;
  let heightActive = false;
  let gasActive = false;
  let onCount = 0;
  let cutOffCount = 0;
  let ended = false;

  for (let i = 0; i < (lines?.length ?? 0); i++) {
    const cmd = stripGcodeLine(lines[i]);
    if (!cmd) continue;

    if (ended) {
      errors.push(err('command-after-end', 'machine', `Line ${i + 1}: command "${cmd}" emitted after program end.`));
      continue;
    }

    const upper = cmd.toUpperCase();
    if (upper === lOnU) {
      if (trackGas && !gasActive) {
        errors.push(err('laser-without-gas', 'machine', `Line ${i + 1}: laser-on ("${laserOn}") emitted while assist gas ("${gasOn}") is off.`));
      }
      if (laserActive) {
        errors.push(err('nested-laser-on', 'machine', `Line ${i + 1}: nested laser-on ("${laserOn}") while laser is already active.`));
      } else {
        laserActive = true;
        onCount++;
      }
      continue;
    }

    if (upper === lOffU) {
      if (trackHeight && heightActive) {
        errors.push(err('height-active-at-laser-off', 'machine', `Line ${i + 1}: capacitive height follower ("${heightOn}") was not disabled before "${laserOff}".`));
      }
      if (laserActive) {
        laserActive = false;
        cutOffCount++;
      } else if (!seenRapidAxis) {
        seenInitialLaserOff = true;
      }
      continue;
    }

    if (hOnU && upper === hOnU) {
      if (!laserActive) {
        errors.push(err('height-without-laser', 'machine', `Line ${i + 1}: height-follower ON ("${heightOn}") emitted while laser is off.`));
      }
      if (trackHeight) heightActive = true;
      continue;
    }

    if (hOffU && upper === hOffU) {
      if (trackHeight) heightActive = false;
      continue;
    }

    if (gOnU && upper === gOnU) {
      if (trackGas) gasActive = true;
      continue;
    }

    if (gOffU && upper === gOffU) {
      if (laserActive) {
        errors.push(err('gas-off-while-laser-on', 'machine', `Line ${i + 1}: assist gas ("${gasOff}") shut off while laser is still firing.`));
      }
      if (trackGas) gasActive = false;
      continue;
    }

    const tokens = upper.split(/\s+/);
    const hasWord = re => tokens.some(t => re.test(t));

    if (tokens.includes('M30') || tokens.includes('M02') || tokens.includes('M2')) {
      ended = true;
      if (tokens.length > 1) {
        errors.push(err('mixed-end-line', 'machine', `Line ${i + 1}: program end ("${cmd}") cannot be combined with other commands on the same line.`));
      }
      if (laserActive) errors.push(err('unclosed-laser-on', 'machine', `Line ${i + 1}: program ended while laser is still active.`));
      if (trackHeight && heightActive) errors.push(err('unclosed-height-on', 'machine', `Line ${i + 1}: program ended while height follower is still active.`));
      if (trackGas && gasActive) errors.push(err('unclosed-gas-on', 'machine', `Line ${i + 1}: program ended while assist gas is still on.`));
    }

    if (hasWord(/^G0?0$/)) {
      if (laserActive) {
        errors.push(err('rapid-while-laser-on', 'machine', `Line ${i + 1}: rapid move ("${cmd}") emitted while laser is active.`));
      }
      const movesXYAB = tokens.some(t => /^[XYABC]/.test(t));
      if (movesXYAB && !hasWord(/^G53$/)) {
        if (!seenInitialLaserOff) {
          errors.push(err('missing-initial-laser-off', 'machine', `Line ${i + 1}: initial laser-off ("${laserOff}") must precede first rapid move.`));
        }
        seenRapidAxis = true;
      }
    }

    if (hasWord(/^G91$/) && laserActive) {
      errors.push(err('probe-while-laser-on', 'machine', `Line ${i + 1}: incremental G91 probe emitted while laser is active.`));
    }

    if (hasWord(/^(G38\.2|G31)$/) && laserActive) {
      errors.push(err('probe-while-laser-on', 'machine', `Line ${i + 1}: surface-seek command emitted while laser is active.`));
    }

    if (hasWord(/^G0?1$/)) {
      const movesXYAB = tokens.some(t => /^[XYABC]/.test(t));
      if (movesXYAB && !laserActive) {
        errors.push(err('cut-while-laser-off', 'machine', `Line ${i + 1}: cutting G1 move emitted while laser is off.`));
      }
    }
  }

  if (!ended) {
    if (laserActive) errors.push(err('unclosed-laser-on', 'machine', 'Laser-on command has no matching laser-off before end of program.'));
    if (trackHeight && heightActive) errors.push(err('unclosed-height-on', 'machine', 'Height-follower ON has no matching OFF before end of program.'));
    if (trackGas && gasActive) errors.push(err('unclosed-gas-on', 'machine', 'Assist-gas ON has no matching OFF before end of program.'));
  }
  if (onCount !== cutOffCount) {
    errors.push(err('pierce-cut-mismatch', 'machine', `Pierce/cut M-code mismatch (${onCount} laser-on vs ${cutOffCount} cut laser-off).`));
  }

  return { ok: errors.length === 0, errors, warnings };
}

function parseAxisWords(tokens) {
  const words = {};
  for (const tok of tokens) {
    if (/^[GM]\d/.test(tok) || tok.startsWith('$') || tok.startsWith('#')) continue;
    const letter = tok[0];
    if (!/[XYZABCFPS]/.test(letter)) continue;
    const rawNum = tok.slice(1);
    if (!NUMBER_RE.test(rawNum)) {
      return { error: `Malformed parameter token "${tok}".` };
    }
    const val = Number(rawNum);
    if (!Number.isFinite(val)) {
      return { error: `Non-finite parameter value in "${tok}".` };
    }
    words[letter] = val;
  }
  return { words };
}

/** Full 5-axis (X, Y, Z, A/C, B) dry-run interpreter & crash checker. */
export function dryRunProgram(plan, program) {
  const errors = [];
  const warnings = [];
  const lines = program?.lines ?? [];
  const machine = plan?.machine;
  const profile = plan?.profile;
  const tube = plan?.job?.tube;

  if (!machine || !profile || !tube) {
    errors.push(err('missing-plan', 'machine', 'Plan context is incomplete for dry-run validation.'));
    return {
      ok: false, errors, warnings,
      stats: { lines: lines.length, pierces: 0, xMin: 0, xMax: 0, yMin: 0, yMax: 0, aMin: 0, aMax: 0, bMin: 0, bMax: 0, zMin: 0, zMax: 0 },
    };
  }

  const { laserOn, laserOff, heightOn, heightOff, gasOn, gasOff, errors: codeErrors } = resolveLaserCodes(machine);
  errors.push(...codeErrors);

  const rotaryWord = machine.rotaryWord || 'A';
  const rotaryUnitsMm = machine.rotaryUnits === 'mm';
  const turn = machine.rotaryReverse ? -1 : 1;
  const requireG40 = machine.controller === 'starfire' && machine.starfire?.kerfCancel !== false;
  const [feedMin, feedMax] = processLimit('feed');
  const minR = profile.kind === 'round' ? profile.radius : Math.min(profile.width, profile.height) / 2;
  const maxR = profile.maxRadius;
  const keepOut = machine.chuckKeepOut ?? 0;
  const headRadius = Number.isFinite(machine.headRadius) ? machine.headRadius : 20;
  const chuckLeft = machine.chuck !== 'right';
  const rotaryLimit = machine.rotaryLimit ?? 0;
  const bevelLimit = machine.bevelLimit ?? 45;
  const halfY = (Number.isFinite(machine.travelY) ? machine.travelY : 150) / 2;
  const allowExternalProbe = Boolean(machine.head?.touchOff && machine.head?.sensingMode !== 'internal');

  let units = null; // 'mm' | 'in'
  let absolute = null; // true | false
  let kerfCancelled = false;
  let feedMode = 'G94';
  let probeState = 'idle'; // 'idle' | 'g91' | 'probed'
  let laserActive = false;
  let ended = false;
  let pierces = 0;

  let posX = 0;
  let posY = 0;
  let posRot = 0;
  let posB = 0;
  let posZ = 0;

  let xMin = Infinity, xMax = -Infinity;
  let yMin = Infinity, yMax = -Infinity;
  let aMin = Infinity, aMax = -Infinity;
  let bMin = Infinity, bMax = -Infinity;
  let zMin = Infinity, zMax = -Infinity;
  let cutXLoEff = Infinity, cutXHiEff = -Infinity;

  for (let i = 0; i < lines.length; i++) {
    const raw = lineText(lines[i]);
    if (NON_ASCII_RE.test(raw)) {
      errors.push(err('non-ascii', 'machine', `Line ${i + 1}: contains non-ASCII character.`));
      continue;
    }

    const cmd = stripGcodeLine(raw);
    if (!cmd) continue;

    if (/\b(NaN|Infinity)\b/i.test(cmd)) {
      errors.push(err('non-finite-number', 'machine', `Line ${i + 1}: contains NaN or Infinity.`));
      continue;
    }

    if (ended) {
      errors.push(err('command-after-end', 'machine', `Line ${i + 1}: command "${cmd}" emitted after program end.`));
      continue;
    }

    if (laserOn && cmd === laserOn) {
      if (laserActive) errors.push(err('nested-laser-on', 'machine', `Line ${i + 1}: laser-on while already active.`));
      else {
        laserActive = true;
        pierces++;
      }
      continue;
    }
    if (laserOff && cmd === laserOff) {
      laserActive = false;
      continue;
    }
    if (heightOn && cmd === heightOn) continue;
    if (heightOff && cmd === heightOff) continue;
    if (gasOn && cmd === gasOn) continue;
    if (gasOff && cmd === gasOff) continue;

    const tokens = cmd.toUpperCase().split(/\s+/);
    const parsed = parseAxisWords(tokens);
    if (parsed.error) {
      errors.push(err('malformed-number', 'machine', `Line ${i + 1}: ${parsed.error}`));
      continue;
    }
    const words = parsed.words;

    if (words.S !== undefined && (words.S < 0 || words.S > 1000)) {
      errors.push(err('invalid-power-word', 'machine', `Line ${i + 1}: laser power word S${words.S} outside 0-1000.`));
    }

    let isG53 = false;
    let motionCode = null;
    let isProbe = false;
    let isG92 = false;
    let isDwell = false;
    let hasEnd = false;

    for (const tok of tokens) {
      if (tok === 'G20') {
        if (units === 'mm') {
          posX /= 25.4;
          posY /= 25.4;
          if (rotaryUnitsMm) posRot /= 25.4;
          posZ /= 25.4;
        }
        units = 'in';
      } else if (tok === 'G21') {
        if (units === 'in') {
          posX *= 25.4;
          posY *= 25.4;
          if (rotaryUnitsMm) posRot *= 25.4;
          posZ *= 25.4;
        }
        units = 'mm';
      } else if (tok === 'G90') {
        absolute = true;
        probeState = 'idle';
      } else if (tok === 'G91') {
        if (!allowExternalProbe) {
          errors.push(err('unexpected-g91', 'head', `Line ${i + 1}: G91 incremental mode emitted without external surface seek enabled.`));
        }
        if (laserActive) {
          errors.push(err('g91-while-laser-on', 'machine', `Line ${i + 1}: G91 emitted while laser is active.`));
        }
        absolute = false;
        probeState = 'g91';
      } else if (tok === 'G40') {
        kerfCancelled = true;
      } else if (tok === 'G93') {
        feedMode = 'G93';
      } else if (tok === 'G94') {
        feedMode = 'G94';
      } else if (tok === 'G53') {
        isG53 = true;
      } else if (tok === 'G0' || tok === 'G00') {
        motionCode = 'G0';
      } else if (tok === 'G1' || tok === 'G01') {
        motionCode = 'G1';
      } else if (tok === 'G38.2' || tok === 'G31') {
        isProbe = true;
      } else if (tok === 'G92') {
        isG92 = true;
      } else if (tok === 'G4' || tok === 'G04') {
        isDwell = true;
      } else if (tok === 'M30' || tok === 'M02' || tok === 'M2') {
        hasEnd = true;
        ended = true;
      }
    }

    if (hasEnd && tokens.length > 1) {
      errors.push(err('mixed-end-line', 'machine', `Line ${i + 1}: program end ("${cmd}") cannot be combined with other commands on the same line.`));
    }
    if ((isG92 || isDwell || isProbe) && motionCode) {
      errors.push(err('mixed-command-line', 'machine', `Line ${i + 1}: cannot combine ${isG92 ? 'G92' : isDwell ? 'dwell' : 'probe'} with ${motionCode} motion.`));
    }

    if (isDwell) {
      const dwellVal = words.P ?? words.X;
      if (dwellVal === undefined || dwellVal < 0) {
        errors.push(err('invalid-dwell', 'machine', `Line ${i + 1}: dwell command has invalid delay.`));
      }
      if (!motionCode && !hasEnd) continue;
    }

    if (isG92) {
      if (words.Z !== undefined && units !== null) {
        posZ = words.Z;
        const zMm = posZ * (units === 'in' ? 25.4 : 1);
        zMin = Math.min(zMin, zMm);
        zMax = Math.max(zMax, zMm);
      }
      if (!motionCode && !hasEnd) continue;
    }

    if (isProbe) {
      if (units === null || absolute === null) {
        errors.push(err('missing-modal-setup', 'machine', `Line ${i + 1}: probe before G20/G21 and G90/G91 setup.`));
      } else {
        if (probeState !== 'g91') {
          errors.push(err('probe-requires-g91', 'head', `Line ${i + 1}: probe move must occur inside G91 seek sequence.`));
        }
        if (words.Z === undefined || words.F === undefined || words.F <= 0) {
          errors.push(err('invalid-probe', 'head', `Line ${i + 1}: probe command requires valid Z distance and positive F feed.`));
        }
        probeState = 'probed';
      }
      if (!motionCode && !hasEnd) continue;
    }

    const hasMotionAxes = words.X !== undefined || words.Y !== undefined || words.Z !== undefined
      || words[rotaryWord] !== undefined || words.A !== undefined || words.B !== undefined || words.C !== undefined;

    if (motionCode || (!isG53 && hasMotionAxes && !tokens.some(t => /^G54$|^G17$/.test(t)))) {
      if (units === null) {
        errors.push(err('missing-units', 'machine', `Line ${i + 1}: axis motion before G20/G21 units command.`));
        continue;
      }
      if (absolute === null) {
        errors.push(err('missing-absolute', 'machine', `Line ${i + 1}: axis motion before G90/G91 positioning mode.`));
        continue;
      }
      if (requireG40 && !kerfCancelled) {
        errors.push(err('missing-kerf-cancel', 'machine', `Line ${i + 1}: Starfire axis motion before G40 kerf-compensation cancel.`));
      }
      if (!absolute) {
        errors.push(err('g91-left-active', 'machine', `Line ${i + 1}: G91 incremental mode left active during ${motionCode || 'motion'}.`));
      }
      if (isG53) {
        if (motionCode !== 'G0') errors.push(err('invalid-g53', 'machine', `Line ${i + 1}: G53 move must be a G0 rapid.`));
        continue;
      }

      const scale = units === 'in' ? 1 / 25.4 : 1;
      const toMm = 1 / scale;
      const nextX = words.X !== undefined ? words.X : posX;
      const nextY = words.Y !== undefined ? words.Y : posY;
      const nextRot = words[rotaryWord] !== undefined ? words[rotaryWord] : posRot;
      const nextB = words.B !== undefined ? words.B : posB;
      const nextZ = words.Z !== undefined ? words.Z : posZ;

      const dxOut = nextX - posX;
      const dyOut = nextY - posY;
      const dRotOut = nextRot - posRot;
      const dBOut = nextB - posB;
      const dzOut = nextZ - posZ;

      if (words.X !== undefined) {
        const xMm = nextX * toMm;
        xMin = Math.min(xMin, xMm);
        xMax = Math.max(xMax, xMm);
      }
      if (words.Y !== undefined) {
        const yMm = nextY * toMm;
        yMin = Math.min(yMin, yMm);
        yMax = Math.max(yMax, yMm);
        if (Math.abs(yMm) > halfY + 1e-6) {
          errors.push(err('dry-run-y-limit', 'machine', `Line ${i + 1}: Y${yMm.toFixed(2)} mm exceeds Y travel (+/-${halfY} mm).`));
        }
      }
      if (words[rotaryWord] !== undefined) {
        const deg = rotaryUnitsMm ? (nextRot * toMm) / (RAD * maxR) : nextRot;
        aMin = Math.min(aMin, deg);
        aMax = Math.max(aMax, deg);
      }
      if (words.B !== undefined) {
        if (machine.kinematics === '3-axis') {
          errors.push(err('unexpected-b-axis', 'machine', `Line ${i + 1}: B-axis word emitted in 3-axis (no B axis) mode.`));
        }
        bMin = Math.min(bMin, nextB);
        bMax = Math.max(bMax, nextB);
        if (Number.isFinite(bevelLimit) && Math.abs(nextB) > bevelLimit + 1e-6) {
          errors.push(err('dry-run-bevel-limit', 'machine', `Line ${i + 1}: B${nextB.toFixed(2)} deg exceeds +/-${bevelLimit} deg limit.`));
        }
      }
      if (words.Z !== undefined) {
        const zMm = nextZ * toMm;
        zMin = Math.min(zMin, zMm);
        zMax = Math.max(zMax, zMm);
      }

      if (motionCode === 'G0') {
        if (laserActive) {
          errors.push(err('rapid-while-laser-on', 'machine', `Line ${i + 1}: rapid G0 move emitted while laser is active.`));
        }
        // Critical 5-axis crash guard: never rapid X or rotary A/C while head is tilted (B != 0) or off-center (Y != 0).
        // In 3-axis (X/Y nozzle + rotary chuck) mode, Y lateral positioning is legal when laser is OFF and within travelY.
        const movesXA = words.X !== undefined || words[rotaryWord] !== undefined;
        const offCenterBlocked = machine.kinematics !== '3-axis' && Math.abs(posY * toMm) > 0.01;
        if (movesXA && (Math.abs(posB) > 0.01 || offCenterBlocked)) {
          errors.push(err('rapid-while-tilted', 'machine', `Line ${i + 1}: rapid X/${rotaryWord} move emitted while head is tilted (B${posB.toFixed(2)}) or off-center (Y${(posY * toMm).toFixed(2)}).`));
        }
      } else if (motionCode === 'G1') {
        const f = words.F;
        if (f === undefined || !Number.isFinite(f) || f <= 0) {
          errors.push(err('invalid-move-feed', 'tube', `Line ${i + 1}: G1 move missing positive F feed word.`));
        } else if (dxOut === 0 && dyOut === 0 && dRotOut === 0 && dBOut === 0) {
          if (f < 50 * scale * 0.95 || f > 30000 * scale) {
            errors.push(err('invalid-plunge-feed', 'head', `Line ${i + 1}: Z plunge feed F${f} is outside valid bounds.`));
          }
        } else {
          if (!laserActive) {
            errors.push(err('cut-while-laser-off', 'machine', `Line ${i + 1}: G1 cut emitted while laser is off.`));
          }
          const tiltReach0 = headRadius * Math.sin(Math.abs(posB) * RAD);
          const tiltReach1 = headRadius * Math.sin(Math.abs(nextB) * RAD);
          const prevXMm = posX * toMm;
          const nextXMm = nextX * toMm;
          cutXLoEff = Math.min(cutXLoEff, prevXMm - tiltReach0, nextXMm - tiltReach1);
          cutXHiEff = Math.max(cutXHiEff, prevXMm + tiltReach0, nextXMm + tiltReach1);

          const dxMm = Math.abs(dxOut) * toMm;
          const dyMm = Math.abs(dyOut) * toMm;
          let rotMinMm = 0;
          let rotMaxMm = 0;
          let rotExactMm = 0;

          if (dRotOut !== 0) {
            if (rotaryUnitsMm) {
              const distMm = Math.abs(dRotOut) * toMm;
              const dPhi = distMm / maxR;
              rotMinMm = profile.kind === 'round' ? distMm : dPhi * minR;
              rotMaxMm = distMm;
              if (profile.kind !== 'round' && profile.sAt) {
                const phi0 = (turn * posRot * toMm) / maxR;
                const phi1 = (turn * nextRot * toMm) / maxR;
                rotExactMm = Math.abs(profile.sAt(phi1) - profile.sAt(phi0));
              } else {
                rotExactMm = distMm;
              }
            } else {
              const dPhi = Math.abs(dRotOut) * RAD;
              rotMinMm = dPhi * minR;
              rotMaxMm = dPhi * maxR;
              rotExactMm = profile.sAt
                ? Math.abs(profile.sAt(turn * nextRot * RAD) - profile.sAt(turn * posRot * RAD))
                : rotMaxMm;
            }
          }

          const dSurfMin = Math.hypot(dxMm, dyMm, Math.min(rotMinMm, rotExactMm));
          const dSurfMax = Math.hypot(dxMm, dyMm, Math.max(rotMaxMm, rotExactMm));
          const loAllowed = feedMin * 0.95;
          const hiAllowed = feedMax * 1.05;

          if (feedMode === 'G93') {
            if (dSurfMax > 0.5) {
              const speedLo = f * dSurfMin;
              const speedHi = f * dSurfMax;
              if (speedHi < loAllowed || speedLo > hiAllowed) {
                errors.push(err('dry-run-feed-out-of-range', 'tube', `Line ${i + 1}: G93 inverse-time feed F${f} yields out-of-range surface speed.`));
              }
            }
          } else {
            const dProg = Math.hypot(dxOut, dyOut, dRotOut, dBOut, dzOut);
            if (dProg > 1e-6 && dSurfMax > 0.05) {
              const speedLo = (f * dSurfMin) / dProg;
              const speedHi = (f * dSurfMax) / dProg;
              if (speedHi < loAllowed || speedLo > hiAllowed) {
                errors.push(err('dry-run-feed-out-of-range', 'tube', `Line ${i + 1}: G94 feed F${f} yields surface speed outside [${feedMin}, ${feedMax}] mm/min.`));
              }
            }
          }
        }
      }

      posX = nextX;
      posY = nextY;
      posRot = nextRot;
      posB = nextB;
      posZ = nextZ;
    }
  }

  if (!ended) errors.push(err('missing-program-end', 'machine', 'Program does not end with M30 or M02.'));
  if (probeState === 'g91') errors.push(err('incomplete-probe', 'head', 'G91 surface-seek sequence did not restore G90.'));
  if (xMin <= xMax && Number.isFinite(machine.travelX) && xMax - xMin > machine.travelX + 1e-6) {
    errors.push(err('x-travel-span', 'tube', `Cut path X span (${(xMax - xMin).toFixed(1)} mm) exceeds machine X travel (${machine.travelX} mm).`));
  }
  if (rotaryLimit > 0 && aMin <= aMax && Math.max(Math.abs(aMin), Math.abs(aMax)) > rotaryLimit + 1e-6) {
    errors.push(err('rotary-limit', 'machine', `Rotary travel exceeds the ${rotaryLimit}\u00b0 limit.`));
  }
  if (keepOut > 0 && cutXLoEff <= cutXHiEff) {
    if (chuckLeft && cutXLoEff < keepOut - 1e-6) {
      errors.push(err('chuck-keepout', 'machine', `Simulated cut enters left chuck keep-out zone (< ${keepOut} mm).`));
    } else if (!chuckLeft && cutXHiEff > tube.length - keepOut + 1e-6) {
      errors.push(err('chuck-keepout', 'machine', `Simulated cut enters right chuck keep-out zone (> ${tube.length - keepOut} mm).`));
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      lines: lines.length,
      pierces,
      xMin: Number.isFinite(xMin) ? xMin : 0,
      xMax: Number.isFinite(xMax) ? xMax : 0,
      yMin: Number.isFinite(yMin) ? yMin : 0,
      yMax: Number.isFinite(yMax) ? yMax : 0,
      aMin: Number.isFinite(aMin) ? aMin : 0,
      aMax: Number.isFinite(aMax) ? aMax : 0,
      bMin: Number.isFinite(bMin) ? bMin : 0,
      bMax: Number.isFinite(bMax) ? bMax : 0,
      zMin: Number.isFinite(zMin) ? zMin : 0,
      zMax: Number.isFinite(zMax) ? zMax : 0,
    },
  };
}

/**
 * Deduplicates checks and validator issues by canonical (source + code) so
 * UI error counts, stage badges, and displayed notices ALWAYS match 1:1.
 */
export function validateBeforeEmit(plan, program, { strict = false } = {}) {
  const rawErrors = [];
  const rawWarnings = [];

  for (const c of plan?.checks ?? []) {
    if (c.level === 'error') rawErrors.push(err(c.code || 'plan-check', c.source, c.text));
    else if (c.level === 'warn') rawWarnings.push(warn(c.code || 'plan-check', c.source, c.text));
  }

  const bounds = validateMachineBounds(plan);
  rawErrors.push(...bounds.errors);
  rawWarnings.push(...bounds.warnings);

  const feedKerf = validateFeedAndKerf(plan, { strict });
  rawErrors.push(...feedKerf.errors);
  rawWarnings.push(...feedKerf.warnings);

  const pairing = validatePierceCutPairing(program?.lines ?? [], plan?.machine, plan?.process);
  rawErrors.push(...pairing.errors);
  rawWarnings.push(...pairing.warnings);

  const dryRun = dryRunProgram(plan, program);
  rawErrors.push(...dryRun.errors);
  rawWarnings.push(...dryRun.warnings);

  const dedupe = list => {
    const out = [];
    const seen = new Set();
    for (const item of list) {
      const codeKey = item.code && item.code !== 'plan-check' ? `${item.source}#${item.code}` : null;
      const textKey = `${item.source}|${item.text}`;
      // Special global dedupe: machine-level chuck-keepout or rotary-limit echoes cut-level one.
      if (item.code === 'chuck-keepout' && out.some(o => o.code === 'chuck-keepout')) continue;
      if ((codeKey && seen.has(codeKey)) || seen.has(textKey)) continue;
      if (codeKey) seen.add(codeKey);
      seen.add(textKey);
      out.push(item);
    }
    return out;
  };

  return {
    ok: rawErrors.length === 0,
    errors: dedupe(rawErrors),
    warnings: dedupe(rawWarnings),
    dryRun,
  };
}
