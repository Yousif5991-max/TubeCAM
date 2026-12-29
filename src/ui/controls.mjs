/** Form controls shared by every panel. */

import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { lengthDigits } from '../state/format.mjs';
import { html, useStore } from './h.mjs';
import { Icon } from './icons.mjs';

/** Accepts 60,3 and shop fractions such as 1 1/2. Returns NaN for anything else. */
export function parseNumber(text) {
  const clean = text.trim().replace(',', '.');
  const fraction = clean.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (fraction) return Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3]);
  return /^-?(\d+\.?\d*|\.\d+)$/.test(clean) ? Number(clean) : NaN;
}

/** How each kind of number is shown: `factor` turns the stored value into the shown one. */
function ruleFor(kind, units, step) {
  const inch = units === 'in';
  const plain = (unit, digits, by) => ({ factor: 1, unit, digits, by: step ?? by });
  if (kind === 'angle') return plain('\u00b0', 1, 0.5);
  if (kind === 'count') return plain('', 0, 1);
  if (kind === 'seconds') return plain('s', 1, 0.1);
  if (kind === 'pct') return plain('%', 0, 5);
  if (kind === 'bar') return plain('bar', 1, 0.2);
  if (kind === 'mmRaw') return plain('mm', 2, 0.25);
  if (kind === 'turnRate') return plain('\u00b0/min', 0, 180);
  if (kind === 'rate') return inch ? { factor: 1 / 25.4, unit: 'in/min', digits: 0, by: 5 } : plain('mm/min', 0, 100);
  if (!inch) return plain('mm', lengthDigits(units), 1);
  const by = (step ?? 1) < 1 ? 0.005 : Math.max(1, Math.round(((step ?? 1) / 25.4) * 16)) / 16;
  return { factor: 1 / 25.4, unit: 'in', digits: lengthDigits(units), by };
}

/** `wrap` is a full turn: 0 less 5 is 355, and there is no smallest or largest. */
function useNumber({ value, onChange, kind = 'length', min = -Infinity, max = Infinity, step, wrap }) {
  const [{ machine }] = useStore();
  const { factor, unit, digits, by } = ruleFor(kind, machine.units, step);
  const show = v => v * factor;
  const read = v => v / factor;
  const text = v => String(Number(show(v).toFixed(digits)));
  const named = v => `${text(v)}${unit && unit !== '\u00b0' ? ' ' : ''}${unit}`;

  const [draft, setDraft] = useState(null);
  const [problem, setProblem] = useState(null);
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => setProblem(null), [value]);

  const commit = typed => {
    setDraft(null);
    const number = parseNumber(typed);
    if (Number.isNaN(number)) {
      setProblem('Enter a number.');
      return;
    }
    const next = wrap ? ((number % wrap) + wrap) % wrap : read(number);
    if (next < min - 1e-9) setProblem(`The smallest is ${named(min)}.`);
    else if (next > max + 1e-9) setProblem(`The largest is ${named(max)}.`);
    else if (Math.abs(next - value) > 1e-9) onChange(next);
  };
  const nudge = dir => {
    const moved = read(Number((show(latest.current) + dir * by).toFixed(4)));
    const next = wrap ? ((moved % wrap) + wrap) % wrap : Math.min(max, Math.max(min, moved));
    if (next !== latest.current) onChange(next);
  };
  return {
    unit, problem, nudge,
    atMin: !wrap && value <= min + 1e-9,
    atMax: !wrap && value >= max - 1e-9,
    input: {
      // Android's number pad may have no minus key.
      type: 'text', inputMode: min < 0 && !wrap ? 'text' : 'decimal', autocomplete: 'off',
      value: draft ?? text(value),
      onFocus: e => e.currentTarget.select(),
      onInput: e => setDraft(e.currentTarget.value),
      onBlur: e => draft !== null && commit(e.currentTarget.value),
      onKeyDown: e => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          nudge(e.key === 'ArrowUp' ? 1 : -1);
        }
      },
    },
  };
}

/** Repeats while held, after a short pause. */
function HoldButton({ onStep, icon, label, disabled, className }) {
  const timer = useRef(0);
  const repeated = useRef(false);
  const step = useRef(onStep);
  step.current = onStep;
  const stop = () => {
    clearTimeout(timer.current);
    clearInterval(timer.current);
  };
  useEffect(() => stop, []);
  const start = () => {
    stop();
    repeated.current = false;
    timer.current = setTimeout(() => {
      repeated.current = true;
      timer.current = setInterval(() => step.current(), 70);
    }, 420);
  };
  // Letting go after a hold also clicks, which must not add one more step.
  const click = () => {
    if (!repeated.current) step.current();
    repeated.current = false;
  };
  return html`<button type="button" class=${className} aria-label=${label} disabled=${disabled}
    onClick=${click} onPointerDown=${start} onPointerUp=${stop} onPointerLeave=${stop} onPointerCancel=${stop}>
    <${Icon} name=${icon} /></button>`;
}

/** Minus, value, plus. */
export function Stepper({ id, label, ...props }) {
  const own = useId();
  const field = id ?? own;
  const n = useNumber(props);
  const name = label.toLowerCase();
  return html`<div class=${`stepper${n.unit ? '' : ' plain'}${n.unit.length > 2 ? ' long' : ''}`}>
      <${HoldButton} icon="minus" label=${`Less: ${name}`} disabled=${n.atMin} onStep=${() => n.nudge(-1)} />
      <span class="value"><input id=${field} aria-label=${id ? undefined : label} ...${n.input} aria-describedby=${n.problem ? `${field}-p` : undefined} /><span class="unit">${n.unit}</span></span>
      <${HoldButton} icon="plus" label=${`More: ${name}`} disabled=${n.atMax} onStep=${() => n.nudge(1)} />
    </div>
    ${n.problem && html`<p class="problem" id=${`${field}-p`} role="alert">${n.problem}</p>`}`;
}

export function NumberField({ label, note, ...props }) {
  const id = useId();
  return html`<div class="row">
    <label for=${id}>${label}${note && html`<small>${note}</small>`}</label>
    <${Stepper} id=${id} label=${label} ...${props} />
  </div>`;
}

/** The protractor with its reading. `children` is the dial. */
export function AngleField({ label, value, min, max, presets, onChange, children }) {
  const id = useId();
  const n = useNumber({ value, onChange, kind: 'angle', min, max });
  return html`<div>
    <div class="angle">
      ${children}
      <div class="reading">
        <label class="sr" for=${id}>${label}</label>
        <div class="big"><input id=${id} style=${`width: ${n.input.value.length + 0.4}ch`} ...${n.input} /><span aria-hidden="true">\u00b0</span></div>
        <div class="nudge">
          <${HoldButton} className="icon" icon="minus" label="Less angle" disabled=${n.atMin} onStep=${() => n.nudge(-1)} />
          <${HoldButton} className="icon" icon="plus" label="More angle" disabled=${n.atMax} onStep=${() => n.nudge(1)} />
        </div>
      </div>
    </div>
    ${n.problem && html`<p class="problem" role="alert">${n.problem}</p>`}
    <div class="presets" role="group" aria-label="Common angles">
      ${presets.map(p => html`<button type="button" class="chip" key=${p} aria-pressed=${Math.abs(value - p) < 0.05} onClick=${() => onChange(p)}>${p}\u00b0</button>`)}
    </div>
  </div>`;
}

export function Segmented({ label, options, value, onChange, tiles = false }) {
  const name = useId();
  return html`<fieldset class=${tiles ? 'seg tiles' : 'seg'}>
    <legend class="sr">${label}</legend>
    ${options.map(o => html`<label key=${o.value}>
      <input type="radio" name=${name} value=${o.value} checked=${o.value === value} onChange=${() => onChange(o.value)} />
      <span>${o.glyph}${o.label}</span>
    </label>`)}
  </fieldset>`;
}

export const Choice = props => html`<div class="block"><span class="name" aria-hidden="true">${props.label}</span><${Segmented} ...${props} /></div>`;

export function Switch({ label, note, checked, onChange }) {
  const id = useId();
  return html`<div class="row">
    <label for=${id}>${label}${note && html`<small>${note}</small>`}</label>
    <span class="switch"><input id=${id} type="checkbox" role="switch" checked=${checked} onChange=${e => onChange(e.currentTarget.checked)} /><i></i></span>
  </div>`;
}

export function Select({ label, options, value, onChange, inline }) {
  const id = useId();
  return html`<div class=${inline ? 'field inline' : 'field'}><label for=${id}>${label}</label>
    <div class="select">
      <select id=${id} value=${value} onChange=${e => onChange(e.currentTarget.value)}>
        ${options.map(o => html`<option key=${o.value} value=${o.value} selected=${o.value === value}>${o.label}</option>`)}
      </select><${Icon} name="down" />
    </div></div>`;
}

export const IconButton = ({ icon, label, className = 'icon', ...rest }) => html`
  <button type="button" class=${className} aria-label=${label} title=${label} ...${rest}><${Icon} name=${icon} /></button>`;

export const Notice = ({ level, children, onClick }) => (onClick
  ? html`<button type="button" class="notice" data-level=${level} onClick=${onClick}><${Icon} name=${level} /><span>${children}</span></button>`
  : html`<div class="notice" data-level=${level}><${Icon} name=${level} /><span>${children}</span></div>`);
