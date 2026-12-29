/**
 * 1D stock-bar nesting, common-line miter savings estimator, gas usage,
 * and shop-floor quoting (aligned with ai-manufacturing-tools assumptions).
 */

import { MATERIALS } from './materials.mjs';
import { createProfile } from './profile.mjs';

export const DEFAULT_STOCK_LENGTH_MM = 6000;

/** Indicative shop-floor defaults (EGP; editable assumptions, not live quotes). */
export const DEFAULT_QUOTE_RATES = {
  currency: 'EGP',
  materialPricePerKg: { mild: 48, stainless: 185, aluminium: 210 },
  machineRatePerHour: 1800,
  setupCost: 600,
  gasCostPerLiter: { N2: 0.08, O2: 0.05, Air: 0.01 },
  marginPct: 20,
  vatPct: 14,
};

function profileGroupKey(tube) {
  const mat = tube.material || 'mild';
  if (tube.shape === 'round') return `round|${tube.od}|${tube.wall}|${mat}`;
  if (tube.shape === 'square') return `square|${tube.width}|${tube.wall}|${mat}`;
  return `rect|${tube.width}x${tube.height}|${tube.wall}|${mat}`;
}

/**
 * First-Fit Decreasing 1D bar packing grouped by tube profile & material.
 * Accounts for chuck clamp end allowance, cut kerf gap, and common-line end savings.
 */
export function nestJobs(jobs, {
  stockLength = DEFAULT_STOCK_LENGTH_MM,
  chuckAllowance = 120,
  gap = 5,
  commonLineSavings = true,
} = {}) {
  const usable = Math.max(100, stockLength - chuckAllowance);
  const groups = new Map();

  for (const job of jobs ?? []) {
    if (!job?.tube || !Number.isFinite(job.tube.length) || job.tube.length <= 0) continue;
    const key = profileGroupKey(job.tube);
    if (!groups.has(key)) groups.set(key, { key, tube: job.tube, items: [] });
    const qty = Math.max(1, Math.round(job.qty ?? 1));
    for (let q = 0; q < qty; q++) {
      const canCommonLine = commonLineSavings
        && job.left?.type === 'straight'
        && job.right?.type === 'straight';
      groups.get(key).items.push({
        id: job.id,
        name: job.name || 'Part',
        length: job.tube.length,
        commonLine: canCommonLine,
      });
    }
  }

  const results = [];
  for (const group of groups.values()) {
    const sorted = [...group.items].sort((a, b) => b.length - a.length);
    const bars = [];
    const oversized = [];

    for (const item of sorted) {
      if (item.length > usable) {
        oversized.push(item);
        continue;
      }
      let placed = false;
      for (const bar of bars) {
        const extraGap = bar.parts.length === 0 ? 0 : (item.commonLine && bar.parts[bar.parts.length - 1].commonLine ? 0.5 : gap);
        if (bar.used + extraGap + item.length <= usable + 1e-6) {
          bar.used += extraGap + item.length;
          bar.gapSaved += extraGap < gap && bar.parts.length > 0 ? gap - extraGap : 0;
          bar.parts.push(item);
          placed = true;
          break;
        }
      }
      if (!placed) {
        bars.push({
          index: bars.length + 1,
          stockLength,
          usable,
          used: item.length,
          gapSaved: 0,
          parts: [item],
        });
      }
    }

    const totalUsed = bars.reduce((s, b) => s + b.used, 0);
    const totalStock = bars.length * stockLength;
    const utilizationPct = totalStock > 0 ? (totalUsed / totalStock) * 100 : 0;
    const savedGapsMm = bars.reduce((s, b) => s + b.gapSaved, 0);
    const barDetails = bars.map(b => ({
      ...b,
      remnant: Math.max(0, Math.round((stockLength - chuckAllowance - b.used) * 10) / 10),
    }));

    results.push({
      key: group.key,
      tube: group.tube,
      bars: barDetails,
      barCount: barDetails.length,
      partCount: group.items.length,
      utilizationPct: Math.round(utilizationPct * 10) / 10,
      savedGapsMm: Math.round(savedGapsMm * 10) / 10,
      oversized,
    });
  }

  return results;
}

/**
 * Estimates part material weight, assist-gas liters, laser run cost, and total quote.
 * Reuses density & margin conventions from Yousif's `ai-manufacturing-tools`.
 */
export function estimateQuote(plan, rates = DEFAULT_QUOTE_RATES) {
  const { job, process, stats } = plan;
  const mat = MATERIALS[job.tube.material] ?? MATERIALS.mild;
  const profile = plan.profile ?? createProfile(job.tube);
  const weightKg = stats?.weight ?? (profile.area * job.tube.length * mat.density) / 1e6;
  const runHours = (stats?.duration ?? 0) / 3600;
  const gas = process?.assistGas ?? 'O2';
  const pressureBar = Number.isFinite(process?.gasPressureBar) ? process.gasPressureBar : 0.6;

  // Approximate nozzle flow L/min scaled by absolute pressure ratio (1.5 mm nozzle ballpark).
  const flowLpm = Math.max(8, pressureBar * 16 + 10);
  const gasLiters = flowLpm * ((stats?.duration ?? 0) / 60);

  const matCost = weightKg * (rates.materialPricePerKg[job.tube.material] ?? 48);
  const machineCost = runHours * rates.machineRatePerHour;
  const gasCost = gasLiters * (rates.gasCostPerLiter[gas] ?? 0.05);
  const subtotal = matCost + machineCost + gasCost + rates.setupCost;
  const withMargin = subtotal * (1 + rates.marginPct / 100);
  const total = withMargin * (1 + rates.vatPct / 100);

  return {
    currency: rates.currency,
    weightKg: Math.round(weightKg * 100) / 100,
    gas,
    gasLiters: Math.round(gasLiters * 10) / 10,
    materialCost: Math.round(matCost),
    machineCost: Math.round(machineCost),
    gasCost: Math.round(gasCost),
    setupCost: rates.setupCost,
    total: Math.round(total),
  };
}

/** Formats 1D bar-nesting output as an Excel-ready CSV cut list for suppliers & shop floors. */
export function buildCutListCsv(nests, stockLength = DEFAULT_STOCK_LENGTH_MM) {
  const esc = v => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const rows = [['Profile', 'Material', 'Bar #', 'Stock (mm)', 'Part', 'Length (mm)', 'Common-Line', 'Bar Remnant (mm)', 'Bar Util %']];
  for (const g of nests ?? []) {
    const t = g.tube;
    const prof = t.shape === 'round'
      ? `OD ${t.od} x ${t.wall}`
      : (t.shape === 'square' ? `${t.width} x ${t.width} x ${t.wall}` : `${t.width} x ${t.height} x ${t.wall}`);
    for (const b of g.bars ?? []) {
      const util = b.stockLength > 0 ? Math.round((b.used / b.stockLength) * 1000) / 10 : 0;
      for (const pt of b.parts ?? []) {
        rows.push([prof, t.material || 'mild', b.index, b.stockLength || stockLength, pt.name, pt.length, pt.commonLine ? 'Yes' : 'No', b.remnant, util]);
      }
    }
  }
  return `${rows.map(r => r.map(esc).join(',')).join('\n')}\n`;
}
