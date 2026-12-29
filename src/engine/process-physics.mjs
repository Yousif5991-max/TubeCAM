/**
 * Fast, deterministic analytical fiber-laser process estimator.
 *
 * NOTE: This is NOT a CFD/FEA thermal physics solver. It uses energy-density
 * ratios (J/mm, J/mm^2) against the 1-6 kW IPG/Raycus table baselines to flag
 * likely dross, burr, or pierce blow-out risk before cutting scrap.
 */

import { startingProcess } from './materials.mjs';

/** Estimates linear heat input, wall energy density, dross risk, and tuning hints. */
export function estimateCutPhysics(plan) {
  const { job, machine, process } = plan;
  const kw = process.laserPowerKw ?? machine?.laserPowerKw ?? 2;
  const baseline = startingProcess(job.tube, kw);
  const wallMm = Math.max(0.5, Number(job.tube.wall) || 1);
  const powerPct = Math.max(1, Math.min(100, Number(process.laserPower) || 100));
  const feedMmMin = Math.max(50, Number(process.feed) || baseline.feed);
  const feedMmSec = feedMmMin / 60;
  const activeWatts = kw * 1000 * (powerPct / 100);

  const heatInputJmm = activeWatts / feedMmSec;
  const wallEnergyJmm2 = heatInputJmm / wallMm;
  const baseWatts = kw * 1000 * ((baseline.laserPower ?? 100) / 100);
  const baseHeat = baseWatts / (baseline.feed / 60);
  const heatRatio = baseHeat > 0 ? heatInputJmm / baseHeat : 1;

  const gas = process.assistGas ?? baseline.assistGas;
  const pressure = Number.isFinite(process.gasPressureBar) ? process.gasPressureBar : baseline.gasPressureBar;
  const hints = [];

  let drossScore = 0;
  if (heatRatio > 1.35) {
    drossScore += 2;
    hints.push(`Heat input ${Math.round((heatRatio - 1) * 100)}% above table baseline; raise feed or lower power to curb bottom dross.`);
  } else if (heatRatio > 1.15) {
    drossScore += 1;
    hints.push('Slightly high heat input; watch for melt-back on tight corners.');
  } else if (heatRatio < 0.72) {
    drossScore += 1;
    hints.push('Low energy density; risk of incomplete cut-through — slow feed or check focus.');
  }

  const pressureBaselineSupported = gas === baseline.assistGas;
  if (!pressureBaselineSupported) {
    hints.push(`No ${gas} pressure baseline for ${job.tube.material} in this cut table; check the machine's ${gas} cut chart.`);
  }
  if (gas === 'N2' && pressureBaselineSupported && pressure < baseline.gasPressureBar * 0.75) {
    drossScore += 2;
    hints.push(`N2 pressure (${pressure} bar) is low for ${job.tube.material}; raise toward ${baseline.gasPressureBar} bar to prevent burr.`);
  }
  if (gas === 'O2' && job.tube.material === 'stainless') {
    drossScore += 1;
    hints.push('O2 on stainless leaves oxide scale; switch to N2 for bright weld-ready edges.');
  }
  if (Number.isFinite(process.focusMm) && Math.abs(process.focusMm - baseline.focusMm) > 1.5) {
    drossScore += 1;
    hints.push(`Focus (${process.focusMm} mm) differs >1.5 mm from table (${baseline.focusMm} mm); may widen kerf or add striations.`);
  }

  let pierceScore = 0;
  const delay = Number.isFinite(process.pierceDelay) ? process.pierceDelay : baseline.pierceDelay;
  if (delay < baseline.pierceDelay * 0.7 && wallMm >= 2.5) {
    pierceScore += 2;
    hints.push(`Pierce delay (${delay} s) is short for ${wallMm} mm wall; raise toward ${baseline.pierceDelay} s.`);
  }
  if (gas === 'O2' && wallMm >= 3 && pressure > 1.5) {
    pierceScore += 1;
    hints.push(`High O2 pressure (${pressure} bar) on ${wallMm} mm mild steel risks pierce blow-out.`);
  }

  const level = s => (s >= 2 ? 'high' : (s === 1 ? 'medium' : 'low'));
  return {
    model: 'analytical-v1 (not CFD/FEA)',
    activeWatts: Math.round(activeWatts),
    heatInputJmm: Math.round(heatInputJmm * 10) / 10,
    wallEnergyJmm2: Math.round(wallEnergyJmm2 * 10) / 10,
    heatRatio: Math.round(heatRatio * 100) / 100,
    drossRisk: !pressureBaselineSupported && drossScore < 2 ? 'unknown' : level(drossScore),
    pierceRisk: level(pierceScore),
    hints,
  };
}
