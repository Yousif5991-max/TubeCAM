/** The tube, always in view: 3D canvas, dimensions, part name and view controls. */

/* global ResizeObserver */

import { render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MATERIALS } from '../engine/materials.mjs';
import { clamp, openingLimit } from '../engine/limits.mjs';
import { bare, plural, tubeSummary } from '../state/format.mjs';
import { TubeView } from '../view/tube-view.mjs';
import { IconButton, Segmented } from './controls.mjs';
import { html, useStore } from './h.mjs';
import { Icon } from './icons.mjs';
import { stageNotes } from './notes.mjs';
import { Toast } from './toast.mjs';

const MODES = { simulate: 'sim', gcode: 'paths' };
/** Pixels covered by the part name and the view buttons, which tighten when space is short. */
const clearFor = height => (height > 240 ? { top: 62, bottom: 64 } : { top: 58, bottom: 52 });
const DEG = 180 / Math.PI;

/** Where an opening ends up when it is dragged by (dx, ds) on the tube. */
function dragged(from, { dx, ds }, job, profile) {
  const x = clamp(Math.round(from.x + dx), openingLimit(job, from, 'x'));
  if (profile.kind === 'round') {
    const raw = (((from.at + (ds / profile.radius) * DEG) % 360) + 360) % 360;
    const stop = Math.round(raw / 15) * 15;
    return { x, at: Math.abs(stop - raw) < 3.5 ? stop % 360 : Math.round(raw) };
  }
  const half = (from.face === 'top' || from.face === 'bottom' ? profile.width : profile.height) / 2;
  const offset = Math.round(clamp(from.offset + ds, [-half, half]));
  return { x, offset: Math.abs(offset) < 2 ? 0 : offset };
}

function Bar({ state, store }) {
  const { job, machine } = state;
  return html`<header class="bar">
    <h1><button type="button" class="job" onClick=${() => store.set({ dialog: 'jobs' })}>
      <strong><span>${job.name}</span><${Icon} name="down" /></strong>
      <small>${tubeSummary(job.tube, machine.units)} \u00d7 ${bare(job.tube.length, machine.units)} ${machine.units}, ${MATERIALS[job.tube.material].name.toLowerCase()}</small>
    </button></h1>
    <${IconButton} icon="undo" label="Undo" disabled=${!store.canUndo()} onClick=${() => store.undo()} />
    <${IconButton} icon="redo" label="Redo" disabled=${!store.canRedo()} onClick=${() => store.redo()} />
    <${IconButton} icon="settings" label="Settings" onClick=${() => store.set({ dialog: 'machine' })} />
  </header>`;
}

function Checks({ state, store }) {
  if (state.proposal) return html`<span class="badge" data-level="preview">Not applied yet</span>`;
  const open = state.plan.checks.filter(c => c.level !== 'info');
  if (!open.length) return null;
  const errors = open.filter(c => c.level === 'error').length;
  const [first] = open;
  const go = () => (first.source === 'machine' || first.source === 'head' ? store.set({ dialog: first.source }) : first.source === 'tube' ? store.go('tube') : store.openCut(first.source));
  return html`<button type="button" class="badge" data-level=${first.level} onClick=${go}>
    <${Icon} name=${first.level} />${errors ? plural(errors, 'problem') : plural(open.length, 'warning')}</button>`;
}

export function Stage({ player, viewApi }) {
  const [state, store] = useStore();
  const { plan, tab, editing, flat, proposed, refit } = state;
  const canvas = useRef(null);
  const overlay = useRef(null);
  const view = useRef(null);
  const latest = useRef(state);
  const drag = useRef(null);
  const [failed, setFailed] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  latest.current = state;
  const open = tab === 'cuts' ? editing : null;
  const marked = useMemo(() => (open ? [open] : proposed), [open, proposed]);

  useEffect(() => {
    const { bootNotice } = latest.current;
    if (bootNotice) {
      store.set({ bootNotice: null });
      store.toast(bootNotice);
    }
  }, []);

  const loadedSlots = useRef(new Map());
  useEffect(() => {
    let active = true;
    let timer = 0;
    let watch = null;
    let stop = null;
    const syncTwin = v => {
      const twin = latest.current.twinMeshes ?? {};
      const prev = loadedSlots.current;
      for (const slot of [...prev.keys()]) {
        if (!twin[slot]) {
          v.clearTwinMesh(slot);
          prev.delete(slot);
        }
      }
      for (const [slot, item] of Object.entries(twin)) {
        const key = item.id ?? item.parsed ?? item.buffer;
        if (prev.get(slot) === key) continue;
        try {
          if (item.parsed?.geometry) v.setTwinGeometry(slot, item.parsed, item.name);
          else if (item.buffer) v.setTwinMesh(slot, item.buffer, item.name);
          prev.set(slot, key);
        } catch (err) {
          store.toast(err?.message || `Could not load ${slot} STL.`);
        }
      }
    };
    const init = () => {
      if (!active || !canvas.current) return;
      const onDrag = event => {
        const { job, plan: now } = latest.current;
        if (event.phase === 'start') drag.current = job.openings.find(o => o.id === event.source);
        if (event.phase === 'move') store.editOpening(event.source, dragged(drag.current, event, job, now.profile), 'drag');
        if (event.phase === 'end') store.settle();
      };
      const onPick = source => {
        const { tab: on, proposal } = latest.current;
        if (on === 'simulate' || proposal) return;
        if (on === 'gcode') store.set({ codeAt: source });
        else if (source) store.openCut(source);
        else if (on === 'cuts') store.set({ editing: null });
      };
      const onFrame = v => render(html`<g>${stageNotes(v, latest.current)}</g>`, overlay.current);
      const onContextLost = () => {
        player.pause();
        setContextLost(true);
      };
      const onContextRestored = () => {
        setContextLost(false);
      };
      try {
        view.current = new TubeView(canvas.current, { onPick, onDrag, onFrame, onContextLost, onContextRestored });
      } catch {
        setFailed(true);
        return;
      }
      const v = view.current;
      if (viewApi) {
        viewApi.current = {
          setPlayback: pb => v.setPlayback(pb),
          setCameraPreset: preset => v.setCameraPreset(preset),
          fit: () => v.fit(),
        };
      }
      watch = new ResizeObserver(([entry]) => v.resize(clearFor(entry.contentRect.height)));
      watch.observe(canvas.current.parentElement);
      stop = player.subscribe((clock, jump) => v.setTime(clock.time, jump));
      // Hydrate initial state once deferred WebGL scene is ready.
      const now = latest.current;
      const openNow = now.tab === 'cuts' ? now.editing : null;
      const markedNow = openNow ? [openNow] : now.proposed;
      v.setPlan(now.plan, { refit: true });
      v.setLook({ mode: MODES[now.tab] ?? 'part', marked: markedNow, editing: openNow, flat: now.flat });
      syncTwin(v);
    };
    // Defer WebGL initialization past first DOM paint so startup UI is immediately interactive.
    const raf = requestAnimationFrame(() => {
      timer = setTimeout(init, 0);
    });
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      watch?.disconnect();
      stop?.();
      if (viewApi) viewApi.current = {};
      view.current?.dispose();
      view.current = null;
      loadedSlots.current.clear();
    };
  }, []);

  const lastRefit = useRef(refit);
  useEffect(() => {
    view.current?.setPlan(plan, { refit: refit !== lastRefit.current });
    lastRefit.current = refit;
  }, [plan]);
  useEffect(() => {
    view.current?.setLook({ mode: MODES[tab] ?? 'part', marked, editing: open, flat });
  }, [tab, marked, open, flat]);

  // Sync loaded digital-twin STL meshes into the live TubeView (single-parse, zero raw buffer retention).
  const twinMeshes = state.twinMeshes ?? {};
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const prev = loadedSlots.current;
    for (const slot of [...prev.keys()]) {
      if (!twinMeshes[slot]) {
        v.clearTwinMesh(slot);
        prev.delete(slot);
      }
    }
    for (const [slot, item] of Object.entries(twinMeshes)) {
      const key = item.id ?? item.parsed ?? item.buffer;
      if (prev.get(slot) === key) continue;
      try {
        if (item.parsed?.geometry) v.setTwinGeometry(slot, item.parsed, item.name);
        else if (item.buffer) v.setTwinMesh(slot, item.buffer, item.name);
        prev.set(slot, key);
      } catch (err) {
        store.toast(err?.message || `Could not load ${slot} STL.`);
      }
    }
  }, [twinMeshes]);

  // Go to a cut when it is the only one marked, and back out afterwards.
  const only = marked.length === 1 ? marked[0] : null;
  const near = useRef(null);
  useEffect(() => {
    if (only) view.current?.focus(only);
    else if (near.current && tab !== 'simulate') view.current?.fit();
    near.current = only;
  }, [only]);

  return html`<main class="stage">
    <canvas ref=${canvas} role="img" aria-label=${`3D view of ${state.job.name}. Every cut is also listed under Cuts.`} />
    <svg class="notes" ref=${overlay} aria-hidden="true" />
    ${failed && html`<p class="stage-message">This device could not start 3D graphics. Everything else still works.</p>`}
    ${!failed && contextLost && html`<p class="stage-message" role="status">3D graphics were paused by the device. Restoring the view\u2026</p>`}
    <${Bar} state=${state} store=${store} />
    <div class="stage-tools">
      <${Segmented} label="View" value=${flat ? 'flat' : 'tube'} onChange=${v => store.set({ flat: v === 'flat' })}
        options=${[{ value: 'tube', label: '3D' }, { value: 'flat', label: 'Flat' }]} />
      <${Checks} state=${state} store=${store} />
      <span class="grow" />
      <${IconButton} className="icon raised" icon="fit" label="Fit the part to the screen" onClick=${() => view.current?.fit()} />
    </div>
    ${!state.dialog && html`<${Toast} />`}
  </main>`;
}
