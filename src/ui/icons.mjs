import { html } from './h.mjs';

const PATHS = {
  tube: 'M8 5.2c2.2 0 4 3 4 6.8s-1.8 6.8-4 6.8S4 15.8 4 12s1.8-6.8 4-6.8ZM8 5.2h9c1.9 0 3.5 3 3.5 6.8s-1.6 6.8-3.5 6.8H8M8 9.3c.9 0 1.7 1.2 1.7 2.7S8.9 14.7 8 14.7 6.3 13.5 6.3 12 7.1 9.3 8 9.3Z',
  cuts: 'M3 7h9.5M3 17h15.5M12.5 7l6 10M3 7v10M15.5 4l-1.2 2M21.5 19l1 1.7',
  ask: 'M4 5h16v11.5h-8.5L7 20.5v-4H4ZM8.5 13V8.5M8.5 13h5M8.5 10.3A2.7 2.7 0 0 1 11.2 13',
  simulate: 'M9 3h6v7l-1.5 3h-3L9 10ZM9 7h6M12 13v3M4 20c1.8-2 4.6-3 8-3s6.2 1 8 3',
  gcode: 'M5 4h10l4 4v12H5ZM15 4v4h4M8.5 12h2M13 12h2.5M8.5 16h4M15 16h.5',
  undo: 'M8.5 5 4 9.5 8.5 14M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3',
  redo: 'M15.5 5 20 9.5 15.5 14M19.5 9.5H10a5.5 5.5 0 0 0 0 11h3',
  settings: 'M4 7h9M18 7h2M4 17h2M11 17h9M15.5 4.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM8.5 14.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M8.5 12h7',
  back: 'M14.5 5 7.5 12l7 7',
  next: 'M9.5 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6 6 18',
  trash: 'M4.5 7h15M9.5 7V4h5v3M6.5 7l1 13h9l1-13M10.5 11v5M13.5 11v5',
  copy: 'M8 8h12v12H8ZM16 8V4H4v12h4',
  send: 'M12 19V5M5.5 11.5 12 5l6.5 6.5',
  play: 'M8 5v14l11.5-7Z',
  pause: 'M8 5v14M16 5v14',
  restart: 'M6 5v14M19 5.5v13L9 12Z',
  save: 'M12 4v11M7 10.5l5 5 5-5M4.5 20h15',
  error: 'M12 3.5 21.5 20h-19ZM12 10v4.5M12 17.3v.2',
  warn: 'M12 3.5 21.5 20h-19ZM12 10v4.5M12 17.3v.2',
  info: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17ZM12 11v5.5M12 7.7v.2',
};

export const Icon = ({ name }) => html`
  <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d=${PATHS[name]} /></svg>`;

const RAD = Math.PI / 180;
const polygon = (cx, cy, r, sides, turn = -90 + 180 / sides) => Array.from({ length: sides }, (_, i) => {
  const t = (turn + (i * 360) / sides) * RAD;
  return `${(cx + r * Math.cos(t)).toFixed(1)},${(cy + r * Math.sin(t)).toFixed(1)}`;
}).join(' ');

/** Little drawings of a tube with the cut in it, using the cut's own angle. */
export function CutGlyph({ type, side = 'right', angle = 45, sides = 6 }) {
  const isEnd = side === 'left' || side === 'right' ? ['straight', 'miter', 'saddle', 'none'].includes(type) : false;
  if (isEnd) {
    const reach = type === 'miter' ? Math.min(26, 24 * Math.tan(angle * RAD)) : 0;
    const flip = side === 'left' ? 'translate(60 0) scale(-1 1)' : null;
    const edge = type === 'saddle' ? `M44 8Q32 20 44 32` : `M${46} 8L${46 - reach} 32`;
    const body = type === 'saddle' ? 'M4 8H44Q32 20 44 32H4' : `M4 8H46L${46 - reach} 32H4`;
    return html`<svg class="glyph" viewBox="0 0 60 40" aria-hidden="true"><g transform=${flip}>
      <path class="metal" d=${body} />
      ${type !== 'none' && html`<path class="cutline" d=${edge} />`}
    </g></svg>`;
  }
  const shape = {
    hole: html`<circle class="gone" cx="30" cy="20" r="7" />`,
    slot: html`<rect class="gone" x="17" y="14.5" width="26" height="11" rx="5.5" />`,
    rect: html`<rect class="gone" x="19" y="13" width="22" height="14" rx="1.5" />`,
    polygon: html`<polygon class="gone" points=${polygon(30, 20, 8.5, Math.round(sides))} />`,
    branch: html`<g><path class="metal" d="M22 21 34 -4h13L36 21" /><ellipse class="gone" cx="29" cy="21" rx="9" ry="6" /></g>`,
  }[type];
  return html`<svg class="glyph" viewBox="0 0 60 40" aria-hidden="true">
    <path class="metal" d="M3 6H57V34H3Z" />${shape}
  </svg>`;
}

/** Tube section shapes for the shape picker. */
export const SectionGlyph = ({ shape }) => html`
  <svg class="i" viewBox="0 0 46 28" aria-hidden="true">
    ${shape === 'round' && html`<circle cx="23" cy="14" r="11.5" /><circle cx="23" cy="14" r="8" />`}
    ${shape === 'square' && html`<rect x="11.5" y="2.5" width="23" height="23" rx="4" /><rect x="15" y="6" width="16" height="16" rx="1.5" />`}
    ${shape === 'rect' && html`<rect x="5" y="5" width="36" height="18" rx="4" /><rect x="8.5" y="8.5" width="29" height="11" rx="1.5" />`}
  </svg>`;
