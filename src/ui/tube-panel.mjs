/** The stock: section, wall, length, material, and 1–6 kW fiber-laser cutting parameters. */

import { useEffect, useRef } from 'preact/hooks';
import { COMMON_SIZES, SAMPLE_JOBS } from '../engine/defaults.mjs';
import { processLimit, tubeLimit } from '../engine/limits.mjs';
import { ASSIST_GASES, LASER_POWERS_KW, MATERIALS } from '../engine/materials.mjs';
import { estimateCutPhysics } from '../engine/process-physics.mjs';
import { bare } from '../state/format.mjs';
import { Choice, Notice, NumberField, Segmented } from './controls.mjs';
import { html, useStore } from './h.mjs';
import { SectionGlyph } from './icons.mjs';

const SHAPES = [['round', 'Round'], ['square', 'Square'], ['rect', 'Rectangular']];
const FIELDS = {
  round: [['od', 'Outside diameter']],
  square: [['width', 'Width'], ['corner', 'Corner radius']],
  rect: [['width', 'Width'], ['height', 'Height'], ['corner', 'Corner radius']],
};

export function TubePanel() {
  const [{ job, plan, machine }, store] = useStore();
  const { tube } = job;
  const chips = useRef(null);
  useEffect(() => {
    const on = chips.current.querySelector('[aria-pressed="true"]');
    if (on) chips.current.scrollLeft = on.offsetLeft - chips.current.offsetLeft - (chips.current.clientWidth - on.offsetWidth) / 2;
  }, [tube.shape]);
  const { units } = machine;
  const { process } = plan;
  const kw = process.laserPowerKw ?? machine.laserPowerKw ?? 2;
  const physics = estimateCutPhysics(plan);
  const field = (key, label, more = {}) => {
    const [min, max] = tubeLimit(tube, key);
    return html`<${NumberField} key=${key} label=${label} value=${tube[key]} min=${min} max=${max} onChange=${v => store.editTube({ [key]: v })} ...${more} />`;
  };
  const setting = (key, label, more) => {
    const [min, max] = processLimit(key);
    return html`<${NumberField} label=${label} value=${process[key]} min=${min} max=${max}
      onChange=${v => store.edit(j => ({ ...j, process: { ...j.process, [key]: v } }), key)} ...${more} />`;
  };
  const same = size => Object.entries(size).every(([key, value]) => tube[key] === value);
  const sizeName = size => Object.values(size).map(v => bare(v, units)).join(' \u00d7 ');

  return html`<div class="panel">
    ${plan.checks.filter(c => c.source === 'tube').map(c => html`<${Notice} key=${c.code || c.text} level=${c.level}>${c.text}</${Notice}>`)}
    <h2 class="sub" style="margin-top:0">Sample jobs (1-tap)</h2>
    <div class="chips" role="group" aria-label="Built-in sample jobs">
      ${SAMPLE_JOBS.map(s => html`<button type="button" class="chip" key=${s.id} title=${s.note}
        aria-pressed=${job.name === s.buildJob().name}
        onClick=${() => store.loadSample(s)}>${s.label}</button>`)}
    </div>
    <${Segmented} tiles label="Tube shape" value=${tube.shape} onChange=${shape => store.editTube({ shape })}
      options=${SHAPES.map(([value, label]) => ({ value, label, glyph: html`<${SectionGlyph} shape=${value} />` }))} />
    <div class="chips" ref=${chips} role="group" aria-label="Common sizes"
      onFocusIn=${e => e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' })}>
      ${COMMON_SIZES[tube.shape].map(size => html`<button type="button" class="chip" key=${sizeName(size)} aria-pressed=${same(size)}
        onClick=${() => store.editTube(size)}>${sizeName(size)}</button>`)}
    </div>
    <div class="rows">
      ${FIELDS[tube.shape].map(([key, label]) => field(key, label))}
      ${field('wall', 'Wall', { step: 0.1 })}
      ${field('length', 'Length', { note: 'Tip to tip, after both end cuts', step: 5 })}
    </div>
    <${Choice} label="Material" value=${tube.material} onChange=${material => store.editTube({ material })}
      options=${Object.entries(MATERIALS).map(([value, m]) => ({ value, label: m.name }))} />
    <dl class="derived">
      <div><dt>Weight</dt><dd>${units === 'in' ? `${(plan.stats.weight * 2.20462).toFixed(2)} lb` : `${plan.stats.weight.toFixed(2)} kg`}</dd></div>
      <div><dt>Around</dt><dd>${bare(plan.profile.perimeter, units)} ${units}</dd></div>
      <div><dt>Inside</dt><dd>${bare(plan.profile.width - 2 * tube.wall, units)} ${units}</dd></div>
    </dl>
    <h2 class="sub">Fiber laser cutting (${kw} kW)</h2>
    <p class="hint">${Object.keys(job.process).length
      ? html`Custom values set for this part. <button type="button" class="link" onClick=${() => store.edit({ process: {} })}>Use ${kw} kW table defaults</button>`
      : `Starting values from 1\u20136 kW IPG/Raycus fiber-laser tables (${kw} kW). Confirm against your machine\u2019s cut chart.`}</p>
    <${Choice} label="Laser source" value=${kw} onChange=${laserPowerKw => store.editMachine({ laserPowerKw: Number(laserPowerKw) })}
      options=${LASER_POWERS_KW.map(p => ({ value: p, label: `${p} kW` }))} />
    <${Choice} label="Assist gas" value=${process.assistGas ?? 'O2'}
      onChange=${assistGas => store.edit(j => ({ ...j, process: { ...j.process, assistGas } }), 'assistGas')}
      options=${ASSIST_GASES.map(g => ({ value: g, label: g }))} />
    <div class="rows">
      ${setting('feed', 'Feed', { kind: 'rate', note: 'Along the metal surface' })}
      ${setting('kerf', 'Kerf width', { step: 0.02 })}
      ${setting('pierceDelay', 'Pierce delay', { kind: 'seconds' })}
      ${setting('laserPower', 'Laser power', { kind: 'pct', note: 'Duty / peak output %' })}
      ${setting('gasPressureBar', 'Gas pressure', { kind: 'bar' })}
      ${setting('focusMm', 'Focus position', { kind: 'mmRaw', note: 'Relative to tube surface' })}
    </div>
    <dl class="derived" style="margin-top:8px">
      <div><dt>Heat input</dt><dd>${physics.heatInputJmm} J/mm</dd></div>
      <div><dt>Dross risk</dt><dd>${physics.drossRisk}</dd></div>
      <div><dt>Pierce risk</dt><dd>${physics.pierceRisk}</dd></div>
    </dl>
    <p class="hint">Analytical estimate (${physics.wallEnergyJmm2} J/mm\u00b2 wall energy, not CFD/FEA).</p>
    ${physics.hints.map(h => html`<${Notice} key=${h} level=${physics.drossRisk === 'high' || physics.pierceRisk === 'high' ? 'warn' : 'info'}>${h}</${Notice}>`)}
  </div>`;
}
