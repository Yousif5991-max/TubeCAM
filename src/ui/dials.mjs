/** Direct ways to set an angle: drag the cut line, or drag round the tube. */

import { useRef } from 'preact/hooks';
import { degrees } from '../state/format.mjs';
import { html } from './h.mjs';

const RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Shared pointer and keyboard handling for a dial drawn in a viewBox. */
function useDial({ width, height, value, min, max, step, read, onChange, wraps = false }) {
  const active = useRef(false);
  const at = event => {
    const box = event.currentTarget.getBoundingClientRect();
    const scale = Math.min(box.width / width, box.height / height);
    const x = (event.clientX - box.left - (box.width - width * scale) / 2) / scale;
    const y = (event.clientY - box.top - (box.height - height * scale) / 2) / scale;
    const next = read(x, y);
    if (next !== null && next !== value) onChange(next);
  };
  return {
    viewBox: `0 0 ${width} ${height}`,
    class: 'dial',
    role: 'slider',
    tabindex: 0,
    'aria-valuemin': min,
    'aria-valuemax': max,
    'aria-valuenow': value,
    'aria-valuetext': degrees(value),
    onPointerDown: e => {
      active.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      at(e);
    },
    onPointerMove: e => active.current && at(e),
    onPointerUp: () => { active.current = false; },
    onPointerCancel: () => { active.current = false; },
    onKeyDown: e => {
      const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!dir) return;
      e.preventDefault();
      const next = value + dir * step;
      onChange(wraps ? ((next % 360) + 360) % 360 : clamp(next, min, max));
    },
  };
}

/** Pull towards round numbers, so 45 is easy to hit with a glove on. */
function snap(value, stops, pull, step) {
  const stop = stops.find(s => Math.abs(s - value) <= pull);
  return stop ?? Math.round(value / step) * step;
}

/** Tick marks every 5 degrees. The number under the handle is left out. */
const Ticks = ({ cx, cy, r, to, dirX, value }) => {
  const out = [];
  for (let d = 0; d <= to; d += 5) {
    const major = d % 15 === 0;
    const sx = dirX * Math.sin(d * RAD);
    const sy = -Math.cos(d * RAD);
    const r0 = r - (major ? 9 : 5);
    out.push(html`<line class=${major ? 'tick major' : 'tick'} x1=${cx + sx * r0} y1=${cy + sy * r0} x2=${cx + sx * r} y2=${cy + sy * r} />`);
    if (major && Math.abs(d - value) > 6) out.push(html`<text x=${cx + sx * (r + 9)} y=${cy + sy * (r + 9)}>${Math.round(d)}</text>`);
  }
  return out;
};

export const MITER_PRESETS = [0, 15, 22.5, 30, 45, 60];
export const JOINT_PRESETS = [30, 45, 60, 75, 90];

/** Side view of a tube end. Drag the cut to tilt it away from square. */
export function MiterDial({ side, angle, max = 75, onChange }) {
  const cx = 116;
  const cy = 96;
  const r = 76;
  const half = 25;
  const m = side === 'left' ? -1 : 1;
  const dial = useDial({
    width: 232, height: 136, value: angle, min: 0, max, step: 0.5, onChange,
    read: (x, y) => {
      const dx = (x - cx) * m;
      const dy = cy - y;
      if (Math.hypot(dx, dy) < 12) return null;
      return clamp(snap(Math.atan2(dx, dy) / RAD, MITER_PRESETS, 1.6, 0.5), 0, max);
    },
  });
  const lean = Math.tan(angle * RAD) * half;
  const top = cx + m * lean;
  const low = cx - m * lean;
  const far = side === 'left' ? 232 : 0;
  const off = side === 'left' ? 0 : 232;
  const hx = cx + m * r * Math.sin(angle * RAD);
  const hy = cy - r * Math.cos(angle * RAD);
  return html`<svg ...${dial} aria-label=${`${side} end miter angle`}>
    <path class="waste" d=${`M${top} ${cy - half}H${off}M${low} ${cy + half}H${off}`} />
    <path class="metal" d=${`M${far} ${cy - half}H${top}L${low} ${cy + half}H${far}`} />
    <line class="axis" x1="0" y1=${cy} x2="232" y2=${cy} />
    <path class="sweep" d=${`M${cx} ${cy}V${cy - r}A${r} ${r} 0 0 ${m > 0 ? 1 : 0} ${hx} ${hy}Z`} />
    <${Ticks} cx=${cx} cy=${cy} r=${r} to=${max} dirX=${m} value=${angle} />
    <line class="tick" x1=${cx} y1=${cy - r} x2=${cx} y2=${cy + half + 8} />
    <line class="cut" x1=${hx} y1=${hy} x2=${low} y2=${cy + half} />
    <circle class="knob" cx=${hx} cy=${hy} r="11" />
  </svg>`;
}

/** This tube standing on the one it joins. Drag it to lean. */
export function JointDial({ angle, min = 30, max = 90, onChange, label }) {
  const cx = 92;
  const cy = 112;
  const r = 88;
  const dial = useDial({
    width: 232, height: 136, value: angle, min, max, step: 0.5, onChange,
    read: (x, y) => clamp(snap(Math.atan2(cy - y, x - cx) / RAD, JOINT_PRESETS, 1.6, 0.5), min, max),
  });
  const dx = Math.cos(angle * RAD);
  const dy = -Math.sin(angle * RAD);
  const w = 17;
  const long = 74;
  const start = s => {
    const bx = cx - dy * w * s;
    const by = cy + dx * w * s;
    const t = (cy - by) / dy;
    return [bx + dx * t, cy];
  };
  const [ax, ay] = start(-1);
  const [bx, by] = start(1);
  const end = s => [cx - dy * w * s + dx * long, cy + dx * w * s + dy * long];
  const [ex, ey] = end(1);
  const [fx, fy] = end(-1);
  const hx = cx + dx * r;
  const hy = cy + dy * r;
  return html`<svg ...${dial} aria-label=${label}>
    <path class="waste" d=${`M8 ${cy}H224M8 134H224`} />
    <path class="metal" d=${`M${ax} ${ay}L${fx} ${fy}L${ex} ${ey}L${bx} ${by}Z`} />
    <path class="sweep" d=${`M${cx} ${cy}H${cx + r}A${r} ${r} 0 0 0 ${hx} ${hy}Z`} />
    ${[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90].map(d => {
      const major = d % 15 === 0;
      const tx = Math.cos(d * RAD);
      const ty = -Math.sin(d * RAD);
      const r0 = r - (major ? 9 : 5);
      return html`<g><line class=${major ? 'tick major' : 'tick'} x1=${cx + tx * r0} y1=${cy + ty * r0} x2=${cx + tx * r} y2=${cy + ty * r} />
        ${major && Math.abs(d - angle) > 6 && html`<text x=${cx + tx * (r + 10)} y=${cy + ty * (r + 10) + (d === 0 ? -6 : 0)}>${d}</text>`}</g>`;
    })}
    <line class="axis" x1="0" y1="123" x2="232" y2="123" />
    <path class="cut" d=${`M${ax} ${ay}L${bx} ${by}`} />
    <line class="cut" x1=${cx} y1=${cy} x2=${hx} y2=${hy} />
    <circle class="knob" cx=${hx} cy=${hy} r="11" />
  </svg>`;
}

/** The tube seen from its right end. Drag to any angle round it. */
export function ClockDial({ value, onChange, label }) {
  const c = 62;
  const r = 37;
  const angle = ((value % 360) + 360) % 360;
  const dial = useDial({
    width: 124, height: 124, value: angle, min: 0, max: 360, step: 5, wraps: true, onChange,
    read: (x, y) => {
      if (Math.hypot(x - c, y - c) < 10) return null;
      const raw = (Math.atan2(x - c, c - y) / RAD + 360) % 360;
      return snap(raw, Array.from({ length: 25 }, (_, i) => i * 15), 3.5, 1) % 360;
    },
  });
  const hx = c + r * Math.sin(angle * RAD);
  const hy = c - r * Math.cos(angle * RAD);
  return html`<svg ...${dial} aria-label=${label}>
    <path class="metal" fill-rule="evenodd" d=${`M${c - r - 4} ${c}a${r + 4} ${r + 4} 0 1 0 ${2 * r + 8} 0a${r + 4} ${r + 4} 0 1 0 ${-2 * r - 8} 0ZM${c - r + 4} ${c}a${r - 4} ${r - 4} 0 1 0 ${2 * r - 8} 0a${r - 4} ${r - 4} 0 1 0 ${-2 * r + 8} 0Z`} />
    ${[0, 90, 180, 270].filter(d => Math.abs(d - angle) > 12 && Math.abs(d + 360 - angle) > 12).map(d => html`<text x=${c + (r + 14) * Math.sin(d * RAD)} y=${c - (r + 13) * Math.cos(d * RAD)}>${d}</text>`)}
    <text class="word" x=${c} y=${c - 6}>from the</text><text class="word" x=${c} y=${c + 6}>right end</text>
    <circle class="knob" cx=${hx} cy=${hy} r="10" />
  </svg>`;
}

/** The same view for square and rectangular tube: tap a side. */
export function FaceDial({ tube, face, onChange }) {
  const height = tube.shape === 'square' ? tube.width : tube.height;
  const k = 66 / Math.max(tube.width, height);
  const w = (tube.width * k) / 2;
  const h = (height * k) / 2;
  const c = 56;
  const sides = {
    top: [-w + 6, -h, w - 6, -h], back: [w, -h + 6, w, h - 6], bottom: [-w + 6, h, w - 6, h], front: [-w, -h + 6, -w, h - 6],
  };
  return html`<svg class="dial" viewBox="0 0 112 112" aria-hidden="true">
    <rect class="metal" x=${c - w} y=${c - h} width=${2 * w} height=${2 * h} rx="7" />
    <rect class="metal" style="fill: var(--plate)" x=${c - w + 7} y=${c - h + 7} width=${2 * w - 14} height=${Math.max(2, 2 * h - 14)} rx="2" />
    ${Object.entries(sides).map(([key, [x1, y1, x2, y2]]) => html`<line key=${key} class=${key === face ? 'face on' : 'face'}
      x1=${c + x1} y1=${c + y1} x2=${c + x2} y2=${c + y2} onClick=${() => onChange(key)} />`)}
  </svg>`;
}
