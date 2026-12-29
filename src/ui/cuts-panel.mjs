/** Every cut in the part, and the editor for the one that is open. */

import { useEffect, useRef } from 'preact/hooks';
import { END_TYPES, OPENING_TYPES } from '../engine/shapes.mjs';
import { endLimit, openingLimit } from '../engine/limits.mjs';
import { endName, endSummary, openingName, openingSummary } from '../state/format.mjs';
import { AngleField, Choice, IconButton, Notice, NumberField, Segmented, Stepper, Switch } from './controls.mjs';
import { ClockDial, FaceDial, JOINT_PRESETS, JointDial, MITER_PRESETS, MiterDial } from './dials.mjs';
import { html, useStore } from './h.mjs';
import { CutGlyph, Icon } from './icons.mjs';

const FACES = [['top', 'Top', 0], ['back', 'Back', 90], ['bottom', 'Bottom', 180], ['front', 'Front', 270]];
const PICK_NAMES = { hole: 'Round hole', slot: 'Slot', rect: 'Rectangle', polygon: 'Polygon', branch: 'Branch hole' };

/** "3" or "2\u20134": when the machine makes this cut. */
function orderOf(plan, source) {
  const orders = plan.cuts.filter(c => c.source === source && !c.error).map(c => c.order);
  if (!orders.length) return '';
  const [first, last] = [Math.min(...orders), Math.max(...orders)];
  return first === last ? String(first) : `${first}\u2013${last}`;
}

function CutList() {
  const [{ job, plan, machine }, store] = useStore();
  const { units } = machine;
  const row = (source, glyph, name, summary) => {
    const problem = plan.checks.find(c => c.source === source && c.level !== 'info');
    return html`<li key=${source}><button type="button" onClick=${() => store.set({ editing: source })}>
      ${glyph}
      <span><strong>${name}</strong><small class=${problem ? 'flag' : null}>${problem?.text ?? summary}</small></span>
      <span class="order"><span class="sr">Cut </span>${orderOf(plan, source)}</span>
    </button></li>`;
  };
  const end = side => row(side, html`<${CutGlyph} type=${job[side].type} side=${side} angle=${job[side].angle} />`,
    `${side === 'left' ? 'Left' : 'Right'} end, ${endName(job[side].type).toLowerCase()}`, endSummary(job[side], units));
  return html`<div class="panel">
    <ol class="cuts">
      ${end('left')}
      ${[...job.openings].sort((a, b) => a.x - b.x).map(o => row(o.id, html`<${CutGlyph} type=${o.type} side=${null} sides=${o.sides} />`, openingName(o), openingSummary(o, job.tube, units)))}
      ${end('right')}
    </ol>
    <button type="button" class="button add" onClick=${() => store.set({ adding: true })}><${Icon} name="plus" />Add an opening</button>
    <p class="hint">Numbers show the cutting order. Tap a cut on the tube to open it.</p>
  </div>`;
}

function Picker() {
  const [, store] = useStore();
  return html`<div class="panel">
    <div class="panel-head">
      <${IconButton} icon="back" label="Back to all cuts" onClick=${() => store.set({ adding: false })} />
      <h2>Add an opening</h2>
    </div>
    <div class="picker">
      ${OPENING_TYPES.map(type => html`<button type="button" key=${type} onClick=${() => store.addOpening(type)}>
        <${CutGlyph} type=${type} side=${null} />${PICK_NAMES[type]}</button>`)}
    </div>
    <p class="hint">A branch hole lets another tube join this one at an angle.</p>
  </div>`;
}

/** Where on the tube's circumference, by dial and by number. */
function Around({ label, tube, value, onChange, face, onFace }) {
  if (tube.shape === 'round' || !onFace) {
    return html`<div class="around">
      <${ClockDial} value=${value} onChange=${onChange} label=${label} />
      <div class="side"><span class="name">${label}</span><${Stepper} label=${label} kind="angle" step=${5} wrap=${360} value=${value} onChange=${onChange} /></div>
    </div>`;
  }
  return html`<div class="around">
    <${FaceDial} tube=${tube} face=${face} onChange=${onFace} />
    <div class="side"><span class="name">${label}</span>
      <${Segmented} label=${label} value=${face} onChange=${onFace} options=${FACES.map(([v, l]) => ({ value: v, label: l }))} /></div>
  </div>`;
}

function EndEditor({ side }) {
  const [{ job }, store] = useStore();
  const end = job[side];
  const { tube } = job;
  const change = patch => store.editEnd(side, patch);
  const limits = key => {
    const [min, max] = endLimit(end, key);
    return { min, max };
  };
  const setType = type => change({ type, angle: type === 'saddle' ? 90 : type === 'miter' ? 45 : end.angle });
  const facing = FACES.find(([, , angle]) => angle === end.turn % 360)?.[0];
  const turnField = label => html`
    <${Around} label=${label} tube=${tube} value=${end.turn} onChange=${turn => change({ turn })}
      face=${facing} onFace=${tube.shape === 'round' ? null : face => change({ turn: FACES.find(([v]) => v === face)[2] })} />
    ${tube.shape !== 'round' && html`<${NumberField} label="Exact direction" kind="angle" step=${5} wrap=${360} value=${end.turn} onChange=${turn => change({ turn })} />`}`;

  return html`<div>
    <${Segmented} tiles label="End cut" value=${end.type} onChange=${setType}
      options=${END_TYPES.map(value => ({ value, label: endName(value), glyph: html`<${CutGlyph} type=${value} side=${side} angle=${45} />` }))} />
    ${end.type === 'miter' && html`
      <${AngleField} label="Miter angle from square" value=${end.angle} ...${limits('angle')} presets=${MITER_PRESETS} onChange=${angle => change({ angle })}>
        <${MiterDial} side=${side} angle=${end.angle} max=${limits('angle').max} onChange=${angle => change({ angle })} />
      </${AngleField}>
      ${turnField('Long side faces')}`}
    ${end.type === 'saddle' && html`
      <${AngleField} label="Angle between the tubes" value=${end.angle} ...${limits('angle')} presets=${JOINT_PRESETS} onChange=${angle => change({ angle })}>
        <${JointDial} label="Angle between the tubes" angle=${end.angle} ...${limits('angle')} onChange=${angle => change({ angle })} />
      </${AngleField}>
      <div class="rows"><${NumberField} label="Mating tube" note="Outside diameter" ...${limits('mate')} value=${end.mate} onChange=${mate => change({ mate })} /></div>
      <${Choice} label="Fit" value=${end.fit} onChange=${fit => change({ fit })}
        options=${[{ value: 'outside', label: 'Outer edge touches' }, { value: 'inside', label: 'Inner edge touches' }]} />
      ${turnField('Leans towards')}
      <${NumberField} label="Off centre" note="Moves the joint sideways" ...${limits('offset')} value=${end.offset} onChange=${offset => change({ offset })} />`}
    ${end.type === 'straight' && html`<p class="hint">Cuts straight across, square to the tube.</p>`}
    ${end.type === 'none' && html`<p class="hint">Leaves this end of the stock as it is.</p>`}
  </div>`;
}

const SIZES = {
  hole: [['size', 'Diameter']],
  slot: [['length', 'Length'], ['width', 'Width']],
  rect: [['length', 'Length'], ['width', 'Width'], ['corner', 'Corner radius']],
  polygon: [['sides', 'Sides', { kind: 'count' }], ['size', 'Across flats']],
  branch: [['size', 'Branch tube', { note: 'Outside diameter' }]],
};

function OpeningEditor({ opening }) {
  const [{ job }, store] = useStore();
  const { tube } = job;
  const change = (patch, key) => store.editOpening(opening.id, patch, key);
  const field = (key, label, more = {}) => {
    const [min, max] = openingLimit(job, opening, key);
    return html`<${NumberField} key=${key} label=${label} value=${opening[key]} min=${min} max=${max} onChange=${v => change({ [key]: v })} ...${more} />`;
  };
  const turns = opening.type !== 'hole' && opening.type !== 'branch';
  const [leanMin, leanMax] = openingLimit(job, opening, 'angle');
  return html`<div>
    ${opening.type === 'branch' && html`<${AngleField} label="Angle between the tubes" value=${opening.angle} min=${leanMin} max=${leanMax} presets=${JOINT_PRESETS} onChange=${angle => change({ angle })}>
      <${JointDial} label="Angle between the tubes" angle=${opening.angle} min=${leanMin} max=${leanMax} onChange=${angle => change({ angle })} />
    </${AngleField}>`}
    <div class="rows">
      ${SIZES[opening.type].map(([key, label, more]) => field(key, label, more))}
      ${turns && field('turn', 'Turned', { kind: 'angle', step: 5, note: 'On the surface of the tube' })}
      ${field('x', 'From the left end', { note: `To the centre${opening.count > 1 ? ' of the first' : ''}. You can also drag it on the tube.` })}
    </div>
    <${Around} label="Position around" tube=${tube} value=${opening.at} onChange=${at => change({ at })} face=${opening.face} onFace=${face => change({ face })} />
    <div class="rows">
      ${tube.shape !== 'round' && field('offset', 'Off centre', { note: 'Across the face' })}
      ${field('count', 'How many along', { kind: 'count' })}
      ${opening.count > 1 && field('pitch', 'Spacing', { note: 'Centre to centre' })}
      ${field('around', 'How many around', { kind: 'count' })}
    </div>
    ${turns && tube.shape === 'round' && html`<${Switch} label="Measure around the curve" note="Off: a flat part this size goes straight through" checked=${opening.wrap} onChange=${wrap => change({ wrap })} />`}
  </div>`;
}

function Editor({ source }) {
  const [{ job, plan }, store] = useStore();
  const opening = job.openings.find(o => o.id === source);
  const order = orderOf(plan, source);
  const panel = useRef(null);
  useEffect(() => panel.current.scrollTo(0, 0), [source]);
  return html`<div class="panel" ref=${panel}>
    <div class="panel-head">
      <${IconButton} icon="back" label="Back to all cuts" onClick=${() => store.set({ editing: null })} />
      <h2>${opening ? openingName(opening) : `${source === 'left' ? 'Left' : 'Right'} end`}${order && html` <span class="order">cut ${order}</span>`}</h2>
      ${opening && html`
        <${IconButton} icon="copy" label="Duplicate" onClick=${() => store.copyOpening(source)} />
        <${IconButton} icon="trash" label="Delete" onClick=${() => store.removeOpening(source)} />`}
    </div>
    ${plan.checks.filter(c => c.source === source).map(c => html`<${Notice} key=${c.text} level=${c.level}>${c.text}</${Notice}>`)}
    ${opening ? html`<${OpeningEditor} opening=${opening} />` : html`<${EndEditor} side=${source} />`}
  </div>`;
}

export function CutsPanel() {
  const [{ editing, adding }] = useStore();
  if (adding) return html`<${Picker} />`;
  return editing ? html`<${Editor} source=${editing} />` : html`<${CutList} />`;
}
