/**
 * Closed-loop Starfire `.cnc` simulation panel:
 * live X/Y/Z/A/B DRO, executing G-code block readout, Prev/Next block step,
 * camera presets, and real-time chuck/bevel collision telemetry.
 */

import { useEffect, useMemo, useState } from 'preact/hooks';
import { buildPlayback, samplePlayback, stepBlock } from '../engine/playback.mjs';
import { programFor } from '../engine/plan.mjs';
import { clock, endName, openingName, toShown } from '../state/format.mjs';
import { SPEEDS } from '../state/player.mjs';
import { IconButton, Notice, Segmented } from './controls.mjs';
import { Icon } from './icons.mjs';
import { html, useStore } from './h.mjs';

const DOING = {
  travel: 'Rapid clear',
  unwind: 'Unwinding rotary',
  probe: 'Seeking surface',
  lift: 'Piercing height',
  tilt: 'Tilting B axis',
  pierce: 'Piercing dwell',
  'laser-on': 'Laser ON',
  'laser-off': 'Laser OFF',
  'gas-on': 'Gas ON',
  'gas-off': 'Gas OFF',
  'height-on': 'Follower ON',
  'height-off': 'Follower OFF',
  lower: 'Lowering to cut',
  cut: 'Cutting',
  retract: 'Lifting clear',
  untilt: 'Resetting B0',
  state: 'Setup',
  end: 'Program end',
};

const PRESETS = [
  ['overview', 'All'],
  ['follow', 'Follow'],
  ['macro', 'Macro'],
  ['chuck', 'Chuck'],
  ['end', 'End'],
];

export function usePlayer(player) {
  const [state, setState] = useState(player.get());
  useEffect(() => {
    setState(player.get());
    return player.subscribe(setState);
  }, [player]);
  return state;
}

function nameOf(cut, job) {
  if (!cut) return '';
  if (cut.kind === 'end') return `${cut.source} end, ${endName(cut.type).toLowerCase()}`;
  const opening = job.openings.find(o => o.id === cut.source);
  if (!opening) return '';
  const name = openingName(opening).toLowerCase();
  return cut.copies > 1 ? `${name} ${cut.copy + 1} of ${cut.copies}` : name;
}

export function SimulatePanel({ player, viewApi }) {
  const [{ plan, machine }] = useStore();
  const { time, duration, playing, speed } = usePlayer(player);
  const { units } = machine;
  const [preset, setPreset] = useState('overview');

  const program = useMemo(() => programFor(plan), [plan]);
  const playback = useMemo(() => buildPlayback(plan, program), [plan, program]);

  useEffect(() => {
    viewApi?.current?.setPlayback?.(playback);
    if (playback.duration > 0) player.load(playback.duration);
    return () => { viewApi?.current?.setPlayback?.(null); };
  }, [playback, viewApi, player]);

  /** Laser active blocks on timeline. */
  const blocks = useMemo(() => {
    const out = [];
    let open = null;
    for (const f of playback.frames) {
      if (f.laser && !open) open = { from: f.t0, to: f.t1 };
      else if (f.laser && open) open.to = f.t1;
      else if (!f.laser && open) { out.push(open); open = null; }
    }
    if (open) out.push(open);
    return out;
  }, [playback]);

  if (!playback.duration && !duration) {
    return html`<div class="panel"><${Notice} level="info">There is nothing to cut yet. Give an end a cut, or add an opening.</${Notice}></div>`;
  }

  const activeDur = playback.duration || duration;
  const at = samplePlayback(playback, Math.min(time, activeDur));
  const done = time >= activeDur;
  const cut = at?.frame?.op >= 0 ? plan.cuts[at.frame.op] : null;
  const show = (mm, digits = units === 'in' ? 3 : 1) => toShown(mm, units).toFixed(digits);
  const axis = (name, unit, value) => html`<div><dt><span>${name}</span><span>${unit}</span></dt><dd>${value}</dd></div>`;
  const hasCollisions = playback.collisions.length > 0;
  const clrText = at?.chuckClearance !== undefined && Number.isFinite(at.chuckClearance)
    ? `${show(at.chuckClearance)} ${units}`
    : 'N/A';

  const pickPreset = value => {
    setPreset(value);
    viewApi?.current?.setCameraPreset?.(value);
  };

  const step = dir => {
    player.pause();
    player.seek(stepBlock(playback, time, dir));
  };

  return html`<div class="panel fixed">
    <dl class="window dro dro-5">
      ${axis('X', units, show(at?.x ?? 0))}
      ${axis('Y', units, show(at?.y ?? 0))}
      ${axis('Z', units, show(at?.h ?? 0, units === 'in' ? 3 : 2))}
      ${machine.rotaryUnits === 'mm'
        ? axis(machine.rotaryWord, units, show((machine.rotaryReverse ? -(at?.a ?? 0) : (at?.a ?? 0)) * (Math.PI / 180) * plan.profile.maxRadius))
        : axis(machine.rotaryWord, 'deg', (machine.rotaryReverse ? -(at?.a ?? 0) : (at?.a ?? 0)).toFixed(1))}
      ${axis('B', 'deg', (at?.b ?? 0).toFixed(1))}
    </dl>
    <div class="sim-meta">
      <span class="pill ok">Synced .cnc · L${at?.lineNumber ?? 1}/${program.lines.length}</span>
      <span class=${`pill ${at?.collision || hasCollisions ? 'bad' : 'ok'}`}>${at?.collision ? `COLLISION L${at.collision.line}` : hasCollisions ? `${playback.collisions.length} alerts` : `Chuck: ${clrText}`}</span>
      <span class="pill">B margin: ${(at?.bevelMargin ?? (machine.bevelLimit ?? 45)).toFixed(1)}°</span>
    </div>
    <p class="sim-line mono" title=${at?.text ?? ''}>${at?.text || 'Ready'}</p>
    <div class="state" data-laser=${at?.laser && !done ? 'on' : 'off'} data-torch=${at?.laser && !done ? 'on' : 'off'}>
      <i /><b>${done ? 'Finished' : DOING[at?.type] ?? 'Running'}</b><span>${done ? '' : nameOf(cut, plan.job)}</span>
      <time>${clock(time)} / ${clock(activeDur)}</time>
    </div>
    <div class="track">
      <svg class="blocks" viewBox=${`0 0 ${activeDur} 12`} preserveAspectRatio="none" aria-hidden="true">
        ${blocks.map(({ from, to }) => html`<rect x=${from} width=${Math.max(0.05, to - from)} height="12" />
          ${time > from && html`<rect class="past" x=${from} width=${Math.max(0.05, Math.min(time, to) - from)} height="12" />`}`)}
      </svg>
      <input type="range" min="0" max=${activeDur} step="0.01" value=${Math.min(time, activeDur)} aria-label="Time in the program"
        aria-valuetext=${`${clock(time)} of ${clock(activeDur)}`}
        onInput=${e => { player.pause(); player.seek(Number(e.currentTarget.value)); }} />
    </div>
    <div class="sim-presets"><${Segmented} label="Camera" value=${preset} onChange=${pickPreset} options=${PRESETS.map(([value, label]) => ({ value, label }))} /></div>
    <div class="transport sim-transport">
      <${IconButton} icon="restart" label="Back to the start" onClick=${() => { player.pause(); player.seek(0); }} />
      <button type="button" class="button step-btn" aria-label="Previous G-code block" onClick=${() => step(-1)}><${Icon} name="back" /></button>
      <button type="button" class="button primary" onClick=${() => (playing ? player.pause() : player.play())}>
        ${playing ? 'Pause' : done ? 'Play again' : 'Play'}</button>
      <button type="button" class="button step-btn" aria-label="Next G-code block" onClick=${() => step(1)}><${Icon} name="next" /></button>
      <${Segmented} label="Speed" value=${speed} onChange=${player.setSpeed} options=${SPEEDS.map(v => ({ value: v, label: `${v}\u00d7` }))} />
    </div>
  </div>`;
}
