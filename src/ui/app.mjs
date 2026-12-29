/** The whole screen: tube on top, controls in a sheet, five steps along the bottom. */

/* global document, ResizeObserver */

import { useEffect, useMemo, useRef } from 'preact/hooks';
import { createSession } from '../assistant/session.mjs';
import { AskPanel } from './ask-panel.mjs';
import { IconButton } from './controls.mjs';
import { CutsPanel } from './cuts-panel.mjs';
import { GcodePanel } from './gcode-panel.mjs';
import { html, StoreContext, useStore } from './h.mjs';
import { Icon } from './icons.mjs';
import { Jobs } from './jobs.mjs';
import { isSettings, Settings } from './settings.mjs';
import { SimulatePanel } from './simulate-panel.mjs';
import { Stage } from './stage.mjs';
import { Toast } from './toast.mjs';
import { TubePanel } from './tube-panel.mjs';

const TABS = [['tube', 'Tube'], ['cuts', 'Cuts'], ['ask', 'Ask'], ['simulate', 'Simulate'], ['gcode', 'G-code']];
const PANELS = { tube: TubePanel, cuts: CutsPanel, ask: AskPanel, simulate: SimulatePanel, gcode: GcodePanel };
const SIZES = ['low', 'half', 'tall'];

/** Drag the handle to give the tube or the controls more room. */
function Grip({ sheet }) {
  const [{ sheet: size }, store] = useStore();
  const drag = useRef(null);
  const height = () => sheet.current.getBoundingClientRect().height;
  const down = e => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, from: height(), moved: false };
  };
  const move = e => {
    const d = drag.current;
    if (!d) return;
    const by = d.y - e.clientY;
    if (Math.abs(by) > 4) d.moved = true;
    if (!d.moved) return;
    const total = sheet.current.parentElement.clientHeight;
    sheet.current.classList.add('dragging');
    sheet.current.style.height = `${Math.min(total * 0.74, Math.max(148, d.from + by))}px`;
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const total = sheet.current.parentElement.clientHeight;
    const now = height();
    sheet.current.classList.remove('dragging');
    sheet.current.style.height = '';
    const targets = { low: 148, half: Math.min(420, Math.max(300, total * 0.43)), tall: total * 0.74 };
    const nearest = SIZES.reduce((a, b) => (Math.abs(targets[b] - now) < Math.abs(targets[a] - now) ? b : a));
    store.set({ sheet: d.moved ? nearest : size === 'half' ? 'tall' : 'half' });
  };
  const key = e => {
    const by = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    store.set({ sheet: SIZES[Math.min(2, Math.max(0, SIZES.indexOf(size) + by))] });
  };
  return html`<button type="button" class="grip" aria-label="Resize the controls" onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up} onKeyDown=${key}
    onClick=${e => e.detail === 0 && store.set({ sheet: size === 'half' ? 'tall' : 'half' })} />`;
}

function Dialog({ title, children }) {
  const [, store] = useStore();
  const box = useRef(null);
  const close = () => store.set({ dialog: null });
  useEffect(() => {
    const before = document.activeElement;
    box.current.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return html`<div class="scrim" onClick=${close} />
    <section class="dialog" ref=${box} role="dialog" aria-modal="true" aria-label=${title} tabindex="-1" onKeyDown=${e => e.key === 'Escape' && close()}>
      <header><${IconButton} icon="close" label="Close" onClick=${close} /><h2>${title}</h2></header>
      <div class="body">${children}</div>
      <${Toast} />
    </section>`;
}

/** The on-screen keyboard makes the page shorter. The field being typed in stays in view. */
function useFieldInView(...boxes) {
  useEffect(() => {
    const watch = new ResizeObserver(() => {
      const field = document.activeElement;
      if (field?.matches('.app input:is([type="text"], [type="password"])')) field.scrollIntoView({ block: 'nearest' });
    });
    for (const box of boxes) watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
}

function Screen({ player }) {
  const [{ tab, sheet: size, dialog, theme, plan }, store] = useStore();
  const session = useMemo(() => createSession(store), [store]);
  const root = useRef(null);
  const viewApi = useRef({});
  const sheet = useRef(null);
  const Panel = PANELS[tab];
  useFieldInView(root, sheet);

  useEffect(() => player.load(plan.duration), [plan]);
  useEffect(() => {
    if (tab !== 'simulate') player.pause();
    else if (!globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches) player.play();
  }, [tab]);

  return html`<div class="app" ref=${root} data-theme=${theme}>
    <div class="shell" inert=${Boolean(dialog)}>
      <${Stage} player=${player} viewApi=${viewApi} />
      <section class="sheet" ref=${sheet} data-size=${tab === 'simulate' ? 'fit' : size} aria-label=${TABS.find(([key]) => key === tab)[1]}>
        ${tab !== 'simulate' && html`<${Grip} sheet=${sheet} />`}
        <${Panel} player=${player} session=${session} viewApi=${viewApi} />
      </section>
      <nav class="tabs" aria-label="Steps">
        ${TABS.map(([key, label]) => html`<button type="button" key=${key} aria-current=${key === tab ? 'page' : undefined} onClick=${() => store.go(key)}>
          <${Icon} name=${key} />${label}</button>`)}
      </nav>
    </div>
    ${isSettings(dialog) && html`<${Dialog} title="Settings"><${Settings} section=${dialog} /></${Dialog}>`}
    ${dialog === 'jobs' && html`<${Dialog} title="Parts"><${Jobs} /></${Dialog}>`}
  </div>`;
}

export const App = ({ store, player }) => html`<${StoreContext.Provider} value=${store}><${Screen} player=${player} /></${StoreContext.Provider}>`;
