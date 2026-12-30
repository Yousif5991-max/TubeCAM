/** Parts list, STEP/IGES CAD import, 1D stock-bar nesting, and indicative quoting. */

import { useId, useMemo, useRef, useState } from 'preact/hooks';
import { importCadFileAsync } from '../engine/cad-import.mjs';
import { buildCutListCsv, estimateQuote, nestJobs } from '../engine/nesting.mjs';
import { bare, tubeSummary } from '../state/format.mjs';
import { isInstalled, pickLocalFile, saveFile } from '../state/host.mjs';
import { IconButton, Notice, NumberField } from './controls.mjs';
import { html, useStore } from './h.mjs';
import { Icon } from './icons.mjs';

export function Jobs() {
  const [{ job, jobs, plan, machine }, store] = useStore();
  const { units } = machine;
  const id = useId();
  const fileRef = useRef(null);
  const [importMsg, setImportMsg] = useState(null);
  const [stockLen, setStockLen] = useState(6000);

  const nests = useMemo(
    () => nestJobs(jobs, { stockLength: stockLen, chuckAllowance: Math.max(80, machine.chuckKeepOut ?? 0) }),
    [jobs, stockLen, machine.chuckKeepOut],
  );
  const quote = useMemo(() => estimateQuote(plan), [plan]);

  const importBytes = async (fileName, bytes) => {
    setImportMsg({ level: 'info', text: `Reading ${fileName}...` });
    try {
      const res = await importCadFileAsync(fileName, bytes);
      if (!res.ok) {
        setImportMsg({ level: 'error', text: res.error || `Could not import ${fileName}.` });
        return;
      }
      const existing = store.get().jobs;
      const importedJobs = Array.isArray(res.parts) && res.parts.length ? res.parts.map(p => p.job) : [res.job];
      store.set({ jobs: [...importedJobs, ...existing] });
      store.openJob(importedJobs[0].id);
      setImportMsg({
        level: res.kernel === 'occt' ? 'info' : 'warn',
        text: `Imported ${res.format.toUpperCase()} (${res.kernel === 'occt' ? 'OpenCascade B-rep' : 'JS fallback'}): ${importedJobs.length} part(s), ${tubeSummary(importedJobs[0].tube, units)} × ${bare(importedJobs[0].tube.length, units)} ${units}. ${res.warnings[0] ?? ''}`,
      });
    } catch (err) {
      setImportMsg({ level: 'error', text: `Could not read ${fileName}: ${err?.message || 'file read error'}.` });
    }
  };

  const handleFile = async e => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await importBytes(file.name, bytes);
    } catch (err) {
      setImportMsg({ level: 'error', text: `Could not read ${file.name}: ${err?.message || 'file read error'}.` });
    }
  };

  const triggerImport = async () => {
    try {
      const picked = await pickLocalFile();
      if (!picked) return;
      if (picked.useInput) {
        fileRef.current?.click();
        return;
      }
      await importBytes(picked.name, picked.bytes);
    } catch (err) {
      setImportMsg({ level: 'error', text: err?.message || 'Could not open file picker.' });
    }
  };

  return html`
    <div class="field">
      <label for=${id}>Name of this part</label>
      <input id=${id} class="text-field" type="text" maxlength="60" value=${job.name}
        onChange=${e => store.edit({ name: e.currentTarget.value.trim() || 'Part' })} />
    </div>
    <div class="actions">
      <button type="button" class="button" onClick=${() => store.copyJob()}><${Icon} name="copy" />Duplicate</button>
      <button type="button" class="button primary" onClick=${() => store.newJob()}><${Icon} name="plus" />New part</button>
    </div>
    <div class="actions" style="margin-top:8px">
      <input type="file" ref=${fileRef} accept=".step,.stp,.iges,.igs,.brep,.sldprt,.sldasm,.solidprt" hidden onChange=${handleFile} />
      <button type="button" class="button" onClick=${triggerImport}><${Icon} name="save" />Import STEP / IGES / BREP</button>
    </div>
    ${importMsg && html`<${Notice} level=${importMsg.level}>${importMsg.text}</${Notice}>`}
    <h3>All parts (${jobs.length})</h3>
    <ul class="jobs">
      ${jobs.map(j => html`<li key=${j.id} aria-current=${j.id === job.id ? 'true' : undefined}>
        <button type="button" onClick=${() => store.openJob(j.id)}>
          <strong>${j.name}</strong><small>${tubeSummary(j.tube, units)} \u00d7 ${bare(j.tube.length, units)} ${units}</small>
        </button>
        ${j.id !== job.id && html`<${IconButton} icon="trash" label=${`Delete ${j.name}`} onClick=${() => store.removeJob(j.id)} />`}
      </li>`)}
    </ul>
    <h3>Bar nesting & quote</h3>
    <${NumberField} label="Stock bar length" value=${stockLen} min=${500} max=${12000} step=${500} onChange=${setStockLen} />
    ${nests.map(g => html`<div key=${g.key} style="margin:8px 0">
      <p class="hint"><strong>${tubeSummary(g.tube, units)}</strong> (${g.tube.material}) — ${g.barCount} bar${g.barCount === 1 ? '' : 's'}, <strong>${g.utilizationPct}%</strong> used${g.savedGapsMm > 0 ? ` · ${g.savedGapsMm} mm saved (common-line)` : ''}</p>
      ${g.bars.map(b => html`<div key=${b.index}>
        <div class="nest-bar" aria-label=${`Bar ${b.index}: ${b.parts.length} parts, remnant ${b.remnant} mm`}>
          ${b.parts.map((pt, i) => html`<span class="nest-seg" key=${i} style=${`width:${(pt.length / b.stockLength) * 100}%`} title=${`${pt.name} (${pt.length} mm)`} />`)}
          <span class="nest-seg remnant" style=${`flex:1`} />
        </div>
        <small class="hint">Bar ${b.index}: ${b.parts.length} part${b.parts.length === 1 ? '' : 's'} · remnant ${bare(b.remnant, units)} ${units}</small>
      </div>`)}
      ${g.oversized.length > 0 && html`<${Notice} level="error">${g.oversized.length} part(s) exceed usable stock length.</${Notice}>`}
    </div>`)}
    <dl class="derived">
      <div><dt>Part weight</dt><dd>${quote.weightKg} kg</dd></div>
      <div><dt>${quote.gas} gas</dt><dd>${quote.gasLiters} L</dd></div>
      <div><dt>Est. quote</dt><dd>${quote.total} ${quote.currency}</dd></div>
    </dl>
    <p class="hint">Indicative estimate (incl. setup, margin & VAT 14% EGP). Confirm local steel & gas rates before quoting.</p>
    <div class="actions" style="margin-top:8px">
      <button type="button" class="button" onClick=${async () => {
        const name = 'tubecam-cut-list.csv';
        const res = await saveFile(name, buildCutListCsv(nests, stockLen));
        const where = isInstalled ? ' in Downloads/TubeCAM' : '';
        store.toast(res === 'saved' ? `Saved ${name}${where}` : 'Preview can\u2019t save files.');
      }}><${Icon} name="save" />Export cut list (CSV)</button>
    </div>`;
}
