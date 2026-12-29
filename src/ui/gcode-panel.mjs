/** The finished Starfire 5-axis fiber-laser program: totals, safety checks, code, and safe export. */

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { buildFscutManifest } from '../engine/fscut-manifest.mjs';
import { emitSafeGcode, programFor } from '../engine/plan.mjs';
import { buildSetupSheet } from '../engine/quality.mjs';
import { GcodeSafetyError } from '../engine/safety.mjs';
import { clock, length, plural } from '../state/format.mjs';
import { copyText, isInstalled, saveFile } from '../state/host.mjs';
import { Notice } from './controls.mjs';
import { html, useStore } from './h.mjs';
import { Icon } from './icons.mjs';

const ROW = 20;
const PAD = 8;

/** Splits a line into comment, motion words, M-codes, and feed/power words. */
function coloured(text) {
  if (text.startsWith('(')) return html`<span class="c">${text}</span>`;
  return text.split(/(\s+)/).map(word => {
    const kind = { G: 'g', M: 'm', F: 'f', S: 'f' }[word[0]];
    return kind ? html`<span class=${kind}>${word}</span>` : word;
  });
}

function Code({ lines, target }) {
  const box = useRef(null);
  const [span, setSpan] = useState({ from: 0, to: 30 });
  const measure = () => {
    const { scrollTop, clientHeight } = box.current;
    const from = Math.max(0, Math.floor(scrollTop / ROW) - 6);
    setSpan({ from, to: from + Math.ceil(clientHeight / ROW) + 12 });
  };
  useEffect(measure, [lines]);
  useEffect(() => {
    if (target >= 0) box.current.scrollTo({ top: target * ROW, behavior: 'smooth' });
  }, [target]);
  return html`<div class="window code" ref=${box} onScroll=${measure} tabindex="0" role="region" aria-label="Program">
    <div style=${`height: ${lines.length * ROW + PAD}px`}>
      ${lines.slice(span.from, span.to).map((l, i) => {
        const n = span.from + i;
        return html`<p key=${n} class=${n === target ? 'at' : null} style=${`top: ${n * ROW}px`} data-n=${n + 1}>${coloured(l.text)}</p>`;
      })}
    </div>
  </div>`;
}

export const fileName = (job, extension) => {
  const raw = typeof job?.name === 'string' ? job.name : '';
  const stem = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'part';
  const ext = typeof extension === 'string' && extension.trim() ? extension.trim() : 'cnc';
  return `${stem}.${ext}`;
};

export function GcodePanel() {
  const [{ plan, machine, codeAt }, store] = useStore();
  const { lines, extension, validation } = useMemo(() => programFor(plan), [plan]);

  // Canonical deduplication: check badge count and rendered error notices ALWAYS match 1:1.
  const checkErrors = plan.checks.filter(c => c.level === 'error');
  const seenErrKeys = new Set();
  for (const c of checkErrors) {
    seenErrKeys.add(c.code ? `${c.source}#${c.code}` : `${c.source}|${c.text}`);
    seenErrKeys.add(c.text);
  }
  const seenWarnKeys = new Set();
  for (const c of plan.checks.filter(w => w.level === 'warn')) {
    seenWarnKeys.add(c.code ? `${c.source}#${c.code}` : `${c.source}|${c.text}`);
    seenWarnKeys.add(c.text);
  }
  const safetyErrors = (validation?.errors ?? []).filter(e => {
    const codeKey = e.code && e.code !== 'plan-check' ? `${e.source}#${e.code}` : null;
    if (e.code === 'chuck-keepout' && checkErrors.some(c => c.code === 'chuck-keepout')) return false;
    return !((codeKey && seenErrKeys.has(codeKey)) || seenErrKeys.has(`${e.source}|${e.text}`) || seenErrKeys.has(e.text));
  });
  const safetyWarnings = (validation?.warnings ?? []).filter(w => {
    const codeKey = w.code && w.code !== 'plan-check' ? `${w.source}#${w.code}` : null;
    return !((codeKey && seenWarnKeys.has(codeKey)) || seenWarnKeys.has(`${w.source}|${w.text}`) || seenWarnKeys.has(w.text));
  });

  const errorCount = checkErrors.length + safetyErrors.length;
  const blocked = errorCount > 0 || !validation?.ok || plan.stats.pierces === 0;
  const name = fileName(plan.job, extension);
  const target = codeAt ? lines.findIndex(l => l.op >= 0 && plan.cuts[l.op].source === codeAt) : -1;
  const sf = machine.starfire ?? { model: 'SF-2100C', feedMode: 'G94' };
  const p = plan.process;
  const kw = p.laserPowerKw ?? machine.laserPowerKw ?? 2;
  const bevelLabel = machine.bevelMode === 'normal' ? `Bevel B \u00b1${machine.bevelLimit ?? 45}\u00b0` : 'Vertical B0';

  const openSource = source => (source === 'machine' || source === 'head'
    ? store.set({ dialog: source })
    : source === 'tube'
      ? store.go('tube')
      : store.openCut(source));

  const safeText = () => {
    try {
      return emitSafeGcode(plan).text;
    } catch (err) {
      const msg = err instanceof GcodeSafetyError
        ? err.errors[0]?.text || err.message
        : 'G-code failed safety validation.';
      store.toast(msg);
      return null;
    }
  };
  const save = async () => {
    const code = safeText();
    if (!code) return;
    const result = await saveFile(name, code);
    const trouble = isInstalled ? 'The file could not be saved.' : 'This preview can\u2019t save files.';
    const where = isInstalled ? ' in Downloads/TubeCAM' : '';
    store.toast(result === 'saved' ? `Saved ${name}${where}` : `${trouble} Use Copy instead.`);
  };
  const copy = async () => {
    const code = safeText();
    if (!code) return;
    store.toast(await copyText(code) ? 'G-code copied' : 'Copying is blocked here.');
  };
  const saveSetup = async () => {
    const code = safeText();
    if (!code) return;
    const sheetName = fileName(plan.job, 'txt').replace(/\.txt$/, '-setup.txt');
    const result = await saveFile(sheetName, buildSetupSheet(plan, code));
    store.toast(result === 'saved' ? `Saved ${sheetName}` : 'Preview can\u2019t save files.');
  };
  const saveFscut = async () => {
    const code = safeText();
    if (!code) return;
    const manifestName = fileName(plan.job, 'json').replace(/\.json$/, '-fscut.json');
    const result = await saveFile(manifestName, buildFscutManifest(plan, code));
    store.toast(result === 'saved' ? `Saved ${manifestName}` : 'Preview can\u2019t save files.');
  };
  const ctrlLabel = machine.controller === 'fscut' ? 'FSCUT / CypCut' : `Starfire ${sf.model}`;

  return html`<div class="panel gcode">
    <dl class="stats">
      <div><dt>Run time</dt><dd>${clock(plan.stats.duration)}</dd></div>
      <div><dt>Cut length</dt><dd>${length(plan.stats.cutLength, machine.units)}</dd></div>
      <div><dt>Pierces</dt><dd>${plan.stats.pierces}</dd></div>
      <div><dt>Lines</dt><dd>${lines.length}</dd></div>
    </dl>
    <p class="hint"><strong>${ctrlLabel}</strong> \u00b7 5-axis ${kw} kW Laser \u00b7 ${p.assistGas ?? 'O2'} ${p.gasPressureBar ?? 0.6} bar \u00b7 ${p.laserPower ?? 100}% \u00b7 ${bevelLabel} \u00b7 ${sf.feedMode} <button type="button" class="link" onClick=${() => store.set({ dialog: 'machine' })}>Configure</button></p>
    ${plan.checks.map(c => html`<${Notice} key=${`${c.source}-${c.code || c.text}`} level=${c.level}
      onClick=${() => openSource(c.source)}>${c.text}</${Notice}>`)}
    ${safetyErrors.map(e => html`<${Notice} key=${`safety-${e.code}-${e.source}-${e.text}`} level="error"
      onClick=${() => openSource(e.source)}>${e.text}</${Notice}>`)}
    ${safetyWarnings.map(w => html`<${Notice} key=${`safety-w-${w.code}-${w.source}-${w.text}`} level="warn"
      onClick=${() => openSource(w.source)}>${w.text}</${Notice}>`)}
    ${plan.stats.pierces === 0 && html`<${Notice} level="info">There is nothing to cut yet. Give an end a cut, or add an opening.</${Notice}>`}
    <${Code} lines=${lines} target=${target} />
    ${errorCount > 0 && html`<p class="hint">Fix ${plural(errorCount, 'problem')} before sending this to the Starfire controller.</p>`}
    <div class="actions">
      <button type="button" class="button" disabled=${blocked} onClick=${copy}><${Icon} name="copy" />Copy</button>
      <button type="button" class="button" disabled=${blocked} onClick=${saveSetup}>Setup sheet</button>
      ${machine.controller === 'fscut' && html`<button type="button" class="button" disabled=${blocked} onClick=${saveFscut}>FSCUT JSON</button>`}
      <button type="button" class="button primary" disabled=${blocked} onClick=${save}><${Icon} name="save" />Save .${extension}</button>
    </div>
  </div>`;
}
