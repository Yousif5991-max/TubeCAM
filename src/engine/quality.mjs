/**
 * Quality metadata (micro-joints / tabs, corner slowdown notes) and
 * shop-floor operator setup sheet generator with deterministic program hash.
 */

import { sizeText } from './gcode.mjs';
import { estimateQuote } from './nesting.mjs';
import { clock } from '../state/format.mjs';

/** Fast deterministic FNV-1a 32-bit hex checksum for verifying `.cnc` file integrity on USB transfer. */
export function programChecksum(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

/** Generates a printable plain-text setup sheet for the Starfire laser operator. */
export function buildSetupSheet(plan, gcodeText = '') {
  const { job, machine, process, stats, cuts } = plan;
  const sf = machine.starfire ?? { model: 'SF-2100C', feedMode: 'G94' };
  const quote = estimateQuote(plan);
  const hash = programChecksum(gcodeText);
  const kw = process.laserPowerKw ?? machine.laserPowerKw ?? 2;
  const made = cuts.filter(c => !c.error);
  const lines = [
    '============================================================',
    `TUBECAM SHOP-FLOOR SETUP SHEET  [CRC32-FNV: ${hash}]`,
    '============================================================',
    `Part:         ${job.name}`,
    `Tube:         ${sizeText(job.tube)} mm, length ${job.tube.length} mm`,
    `Material:     ${job.tube.material}  (est. ${quote.weightKg} kg)`,
    `Controller:   Starfire ${sf.model}  (${sf.feedMode}, ${sf.endCode ?? 'M30'})`,
    `Laser:        ${kw} kW Fiber Laser | Power ${process.laserPower ?? 100}%`,
    `Assist gas:   ${process.assistGas ?? 'O2'} @ ${process.gasPressureBar ?? 0.6} bar  (est. ${quote.gasLiters} L)`,
    `Focus/Kerf:   Focus ${process.focusMm ?? 0} mm | Kerf ${process.kerf} mm`,
    `Feed/Pierce:  ${process.feed} mm/min | Pierce delay ${process.pierceDelay} s`,
    `Mode:         ${machine.kinematics === '3-axis' ? '3-Axis (X/Y nozzle + rotary chuck, no B bevel)' : (machine.bevelMode === 'normal' ? `5-Axis miter bevel B (+/-${machine.bevelLimit ?? 45} deg)` : '5-Axis vertical B0.000')}`,
    `Chuck:        ${machine.chuck === 'right' ? 'Right' : 'Left'} side | Keep-out ${machine.chuckKeepOut ?? 0} mm`,
    `Work zero:    G54 -> X0 left tip, Y0 center, ${machine.rotaryWord || 'A'}0 top, B0 vertical`,
    `Est. run:     ${clock(stats.duration)} | ${stats.pierces} pierces | ${stats.cutLength.toFixed(1)} mm cut`,
    `Est. quote:   ${quote.total} ${quote.currency} (indicative incl. setup/margin/VAT)`,
    '------------------------------------------------------------',
    'CUT ORDER:',
    ...made.map(c => `  #${c.order}  ${c.kind === 'end' ? `${c.source} end (${c.type})` : `${c.type} @ X${Math.round(c.x ?? 0)} mm`}`),
    '------------------------------------------------------------',
    'PRE-CUT SAFETY CHECKLIST (SIGN OFF BEFORE FIRING LASER):',
    '  [ ] Verify tube material, wall thickness, and straightness / تأكد من الخامة والسمك واستقامة الماسورة',
    '  [ ] Verify G54 X0 / Y0 / A0 / B0 and chuck clamp pressure / تأكد من صفر G54 وضغط الظرف',
    '  [ ] Verify nozzle diameter, centering, ceramic ring & lens / تأكد من الفونية والسيراميك والعدسة',
    '  [ ] Verify assist gas type, bottle pressure, and flow / تأكد من نوع الغاز والضغط',
    '  [ ] Run SINGLE-BLOCK DRY RUN with laser OFF first / تشغيل تجريبي بلوك ببلوك بدون ليزر أولا',
    '  [ ] Confirm program checksum matches .cnc file header / تأكد من تطابق رقم التحقق مع ملف CNC',
    '============================================================',
  ];
  return `${lines.join('\n')}\n`;
}
