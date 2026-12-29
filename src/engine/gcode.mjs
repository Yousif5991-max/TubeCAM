/**
 * Starfire CNC (SF-2100C / SF-2100S / SF-2200S / SF-2300S) post-processor
 * for a 5-axis fiber-laser tube cutter:
 *   X  along the tube
 *   Y  lateral offset across tube centerline (0.000 on center)
 *   Z  capacitive nozzle height above tube surface
 *   A  rotary chuck angle (deg, or surface distance at max radius; configurable A/C)
 *   B  bevel-head tilt angle (deg, B0.000 vertical, bounded by +/-bevelLimit)
 *
 * Cutting moves default to G94 units/min with combined-axis surface-speed
 * compensation; G93 inverse-time feed is available as an option.
 * All programs run through deterministic 5-axis safety validation and dry-run
 * simulation before export.
 */

import { CONTROLLERS } from './defaults.mjs';
import { GcodeSafetyError, resolveLaserCodes, validateBeforeEmit } from './safety.mjs';

export { CONTROLLERS };

const RAD = Math.PI / 180;

const TYPE_NAMES = {
  straight: 'straight', miter: 'miter', saddle: 'saddle',
  hole: 'hole', slot: 'slot', rect: 'rectangle', polygon: 'polygon', branch: 'branch hole',
};

/** Controllers expect plain ASCII comments without nested brackets. */
const comment = text => `(${text.replace(/[^\x20-\x7e]/g, '').replace(/[()]/g, '')})`;

export function sizeText(tube) {
  if (tube.shape === 'round') return `round ${tube.od} x ${tube.wall}`;
  if (tube.shape === 'square') return `square ${tube.width} x ${tube.wall}`;
  return `rectangular ${tube.width} x ${tube.height} x ${tube.wall}`;
}

/** Text for lengths, angles, rates, and rotary positions in machine units. */
function formats(machine, profile) {
  const inch = machine.units === 'in';
  const scale = inch ? 1 / 25.4 : 1;
  const digits = inch ? 4 : 3;
  const turn = machine.rotaryReverse ? -1 : 1;
  const fixed = (v, d) => {
    const text = v.toFixed(d);
    return Number(text) === 0 ? (0).toFixed(d) : text;
  };
  const len = v => fixed(v * scale, digits);
  return {
    inch,
    scale,
    fixed,
    len,
    angle: v => fixed(v, 3),
    rate: v => fixed(v * scale, inch ? 1 : 0),
    rotary: a => (machine.rotaryUnits === 'mm' ? len(turn * a * RAD * profile.maxRadius) : fixed(turn * a, 3)),
  };
}

/** What the operator should verify before pressing cycle start. */
function notes(job, machine, process, cuts, sf) {
  const word = machine.rotaryWord || 'A';
  const name = typeof job?.name === 'string' && job.name.trim() ? job.name : 'part';
  const kw = process.laserPowerKw ?? machine.laserPowerKw ?? 2;
  const powerPct = Number.isFinite(process.laserPower) ? process.laserPower : 100;
  const sWord = Math.round(powerPct * 10);
  const gas = process.assistGas || 'N2';
  const pressure = Number.isFinite(process.gasPressureBar) ? ` ${process.gasPressureBar} bar` : '';
  const focus = Number.isFinite(process.focusMm) ? ` Focus ${process.focusMm >= 0 ? '+' : ''}${process.focusMm} mm` : '';
  const bevelMode = machine.bevelMode === 'normal' ? 'normal miter bevel' : 'vertical only';
  const bevelLimit = machine.bevelLimit ?? 45;
  const sensing = machine.head.touchOff && machine.head.sensingMode !== 'internal'
    ? (machine.head.sensingMode === 'switch' ? 'external switch touch-off (G38.2)' : 'external capacitive seek (G38.2)')
    : 'Starfire internal capacitive seek (no G38.2)';

  const is3Axis = machine.kinematics === '3-axis';
  const emitZ = is3Axis ? machine.emitZ !== false : true;
  const modeTitle = is3Axis ? '3-Axis X/Y Nozzle + Rotary Chuck, No B Bevel' : '5-Axis Fiber Laser';
  const axesLine = is3Axis
    ? `Axes: X0 left tip, Y lateral nozzle (+/-${(machine.travelY ?? 150) / 2} mm), ${word}0 top rotary chuck (NO B axis). Set G54.`
    : `Axes: X0 left tip, Y0 center, ${word}0 top, B0 vertical - ${bevelMode}, limit +/-${bevelLimit} deg. Set G54.`;

  const out = [
    `TubeCAM - ${name} (Starfire ${sf.model}, ${modeTitle})`,
    `Tube ${sizeText(job.tube)} mm, part length ${job.tube.length} mm, material ${job.tube.material}`,
    `Fiber Laser ${kw} kW: Power ${powerPct}% (S${sWord}), Gas ${gas}${pressure},${focus}, Kerf ${process.kerf} mm, Feed ${process.feed} mm/min`,
    axesLine,
    emitZ ? `Height sensing: ${sensing}. Z0 is tube surface.` : 'Height sensing: internal/independent follower (Z words omitted).',
  ];

  if (sf.dwellMode === 'internal' && process.pierceDelay > 0) {
    out.push(`Starfire ${sf.model}: internal pierce timer (${process.pierceDelay} s).`);
  }

  let extraLeft = 0;
  let extraRight = 0;
  for (const cut of cuts) {
    if (cut.error || !cut.path) continue;
    for (const p of cut.path) {
      if (p.x < 0) extraLeft = Math.max(extraLeft, -p.x);
      if (p.x > job.tube.length) extraRight = Math.max(extraRight, p.x - job.tube.length);
    }
  }
  if (extraLeft > 0.1 || extraRight > 0.1) {
    const parts = [];
    if (extraLeft > 0.1) parts.push(`${Math.ceil(extraLeft)} mm past left end`);
    if (extraRight > 0.1) parts.push(`${Math.ceil(extraRight)} mm past right end`);
    out.push(`Stock allowance: allow at least ${parts.join(' and ')} for lead-in and scrap.`);
  }

  out.push('SAFETY: Confirm cut chart, nozzle, gas pressure, focus, and dry-run laser OFF first.');
  return out;
}

export function writeGcode(plan, { strict = false } = {}) {
  const { job, machine, process, profile, cuts, steps } = plan;
  const post = machine?.controller && Object.hasOwn(CONTROLLERS, machine.controller) ? CONTROLLERS[machine.controller] : null;
  if (!post) {
    const program = { lines: [], extension: 'cnc' };
    const validation = validateBeforeEmit(plan, program, { strict });
    if (strict) throw new GcodeSafetyError(validation.errors);
    return { ...program, validation };
  }

  const sf = {
    model: 'SF-2100C',
    feedMode: 'G94',
    dwellMode: 'G04P',
    lineNumbers: false,
    endCode: 'M30',
    kerfCancel: true,
    g17: true,
    ...machine.starfire,
  };

  const { inch, scale, fixed, len, angle, rate, rotary } = formats(machine, profile);
  const word = machine.rotaryWord || 'A';
  const codes = resolveLaserCodes(machine);
  const laserOn = codes.laserOn;
  const laserOff = codes.laserOff;
  const heightOn = codes.heightOn;
  const heightOff = codes.heightOff;
  const gasOn = codes.gasOn;
  const gasOff = codes.gasOff;
  const powerPct = Number.isFinite(process.laserPower) ? Math.min(100, Math.max(1, process.laserPower)) : 100;
  const sWord = Math.round(powerPct * 10);

  const lines = [];
  const add = (text, step) => lines.push({
    text, op: step?.op ?? -1, t0: step?.t0 ?? 0, t1: step?.t1 ?? 0,
  });

  for (const text of notes(job, machine, process, cuts, sf)) add(comment(text));

  // Modal setup: units, absolute positioning, XY plane, software-kerf G40 cancel, feed/min.
  const modal = [inch ? 'G20' : 'G21', 'G90'];
  if (sf.g17 !== false) modal.push('G17');
  if (sf.kerfCancel !== false) modal.push('G40');
  modal.push('G94');
  add(modal.join(' '));
  add('G54');

  const last = {};
  const emitAxes = pos => {
    const out = [];
    const emitted = new Set();
    for (const [key, text] of pos) {
      if (last[key] !== text) {
        out.push(`${key}${text}`);
        last[key] = text;
        emitted.add(key);
      }
    }
    return { move: out.join(' '), emitted };
  };
  const axes = pos => emitAxes(pos).move;

  const { head } = machine;
  const is3Axis = machine.kinematics === '3-axis';
  const emitZ = is3Axis ? machine.emitZ !== false : true;

  // Initial safety shutoff in strict reverse order: follower off -> laser off -> gas off.
  if (heightOff) add(heightOff);
  add(laserOff);
  if (gasOff) add(gasOff);

  // Retract Z clear (when emitted) and square/center head BEFORE any X/A rapid move.
  if (emitZ) {
    if (Number.isFinite(machine.safeZ)) {
      add(comment(`Safe machine-Z retract before homing ${is3Axis ? 'Y' : 'Y/B'} and rapid move`));
      add(`G53 G0 Z${len(machine.safeZ)}`);
    } else {
      const initZ = len(head.clearance);
      last.Z = initZ;
      add(comment(`Retract Z to safe clearance before homing ${is3Axis ? 'Y' : 'Y/B'} and rapid move`));
      add(`G0 Z${initZ}`);
    }
  }
  const zeroLen = len(0);
  const zeroAng = angle(0);
  last.Y = zeroLen;
  if (is3Axis) {
    add(`G0 Y${zeroLen}`);
  } else {
    last.B = zeroAng;
    add(`G0 Y${zeroLen} B${zeroAng}`);
  }

  const top = profile.at(0).z;
  let gasActive = false;

  for (const step of steps) {
    const cut = cuts[step.op];
    // Without external probe, heights are referred to the top of the tube.
    const useExternalProbe = Boolean(head.touchOff && head.sensingMode !== 'internal');
    const base = useExternalProbe ? 0 : step.level - top;
    const { from, to } = step;
    const height = len(base + to.h);
    const yText = len(to.y ?? 0);
    const bText = angle(to.b ?? 0);

    switch (step.type) {
      case 'untilt': {
        add(comment(is3Axis ? 'Center nozzle Y0 at safe height' : 'Return bevel head to Y0 B0 at safe height'), step);
        const move = axes(is3Axis ? [['Y', zeroLen]] : [['Y', zeroLen], ['B', zeroAng]]);
        if (move) add(`G0 ${move}`, step);
        break;
      }
      case 'unwind': {
        add(comment(`Unwind rotary axis ${word} at safe height`), step);
        const move = axes([[word, rotary(to.a)]]);
        if (move) add(`G0 ${move}`, step);
        break;
      }
      case 'travel': {
        const copy = cut.copies > 1 ? ` ${cut.copy + 1} of ${cut.copies}` : '';
        const where = cut.kind === 'end' ? `${cut.source} end, ` : '';
        add(comment(`Cut ${cut.order}: ${where}${TYPE_NAMES[cut.type]}${copy}`), step);
        const move = axes([['X', len(to.x)], [word, rotary(to.a)]]);
        if (move) add(`G0 ${move}`, step);
        break;
      }
      case 'probe': {
        if (!emitZ) break;
        const dist = step.probeDistance ?? head.probeDistance;
        add('G91', step);
        add(`${post.probe} Z${len(-dist)} F${rate(head.probeFeed)}`, step);
        add('G90', step);
        add(`G92 Z${len(-head.switchTravel)}`, step);
        break;
      }
      case 'lift':
        if (!emitZ) break;
        last.Z = height;
        add(`G0 Z${height}`, step);
        break;
      case 'tilt': {
        if (is3Axis) {
          const move = axes([['Y', yText]]);
          if (move) {
            add(comment('Move nozzle Y to lateral position before pierce (laser off)'), step);
            add(`G0 ${move}`, step);
          }
        } else {
          add(comment('Tilt bevel head before pierce (laser off)'), step);
          const move = axes([['Y', yText], ['B', bText]]);
          if (move) add(`G0 ${move}`, step);
        }
        break;
      }
      case 'pierce':
        if (gasOn && !gasActive) {
          add(gasOn, step);
          gasActive = true;
        }
        if (machine.emitPowerWord) add(`S${sWord}`, step);
        add(laserOn, step);
        if (sf.dwellMode !== 'internal' && process.pierceDelay > 0) {
          const pText = String(process.pierceDelay);
          add(sf.dwellMode === 'G04X' ? `G04 X${pText}` : `G04 P${pText}`, step);
        }
        break;
      case 'lower':
        if (emitZ) {
          last.Z = height;
          add(`G1 Z${height} F${rate(head.plungeFeed)}`, step);
        }
        if (heightOn) add(heightOn, step);
        if (sf.feedMode === 'G93') add('G93', step);
        break;
      case 'cut': {
        const { move, emitted } = emitAxes([
          ['X', len(to.x)],
          ['Y', yText],
          [word, rotary(to.a)],
          ...(!is3Axis ? [['B', bText]] : []),
          ...(emitZ && head.followHeight ? [['Z', height]] : []),
        ]);
        if (move) {
          if (sf.feedMode === 'G93') {
            add(`G1 ${move} F${fixed(process.feed / step.d, 3)}`, step);
          } else {
            const dxOut = emitted.has('X') ? ((to.x ?? 0) - (from.x ?? 0)) * scale : 0;
            const dyOut = emitted.has('Y') ? ((to.y ?? 0) - (from.y ?? 0)) * scale : 0;
            const dRotOut = emitted.has(word)
              ? (machine.rotaryUnits === 'mm' ? ((to.a ?? 0) - (from.a ?? 0)) * RAD * profile.maxRadius * scale : ((to.a ?? 0) - (from.a ?? 0)))
              : 0;
            const dBOut = emitted.has('B') ? ((to.b ?? 0) - (from.b ?? 0)) : 0;
            const dzOut = emitted.has('Z') ? ((to.h ?? 0) - (from.h ?? 0)) * scale : 0;
            const dProg = Math.hypot(dxOut, dyOut, dRotOut, dBOut, dzOut);
            let fProg = step.d > 1e-6 && dProg > 1e-6 ? (process.feed * dProg) / step.d : process.feed * scale;
            if (!emitted.has('X') && !emitted.has('Y') && !emitted.has(word) && !emitted.has('B') && emitted.has('Z')) {
              fProg = Math.min(fProg, head.plungeFeed * scale);
            }
            const fText = fixed(Math.max(fProg, inch ? 0.01 : 0.1), inch ? 2 : 1);
            add(`G1 ${move} F${fText}`, step);
          }
        }
        break;
      }
      case 'retract':
        if (heightOff) add(heightOff, step);
        add(laserOff, step);
        if (gasOff && gasActive) {
          add(gasOff, step);
          gasActive = false;
        }
        if (sf.feedMode === 'G93') add('G94', step);
        if (emitZ) {
          last.Z = height;
          add(`G0 Z${height}`, step);
        }
        break;
      default:
        throw new Error(`Unknown step: ${step.type}`);
    }
  }

  // Defensive end-of-program cleanup: ensure gas off, Z clear, head vertical/centered.
  if (gasOff && gasActive) {
    add(gasOff);
    gasActive = false;
  }
  if (is3Axis) {
    if (last.Y !== zeroLen) add(`G0 Y${zeroLen}`);
  } else if (last.Y !== zeroLen || last.B !== zeroAng) {
    const move = axes([['Y', zeroLen], ['B', zeroAng]]);
    if (move) add(`G0 ${move}`);
  }
  if (emitZ && Number.isFinite(machine.safeZ)) {
    add(`G53 G0 Z${len(machine.safeZ)}`);
  }

  // Do not emit G92.1 unconditionally so operator X/Y/rotary G92 offsets are preserved.
  if (head.touchOff && head.sensingMode !== 'internal') {
    add(comment('Surface seek used G92 Z only; G92.1 omitted to preserve G54/X/Y/A zeros'));
  }
  add(sf.endCode === 'M02' ? 'M02' : 'M30');

  if (sf.lineNumbers) {
    let n = 10;
    for (const line of lines) {
      if (!line.text.startsWith('(')) {
        line.text = `N${n} ${line.text}`;
        n += 10;
      }
    }
  }

  const program = { lines, extension: post.extension };
  const validation = validateBeforeEmit(plan, program, { strict });
  if (strict && !validation.ok) {
    throw new GcodeSafetyError(validation.errors);
  }
  return { ...program, validation };
}

export function emitSafeGcode(plan) {
  const { lines, extension, validation } = writeGcode(plan, { strict: true });
  return {
    lines,
    text: `${lines.map(l => l.text).join('\n')}\n`,
    extension,
    validation,
  };
}
