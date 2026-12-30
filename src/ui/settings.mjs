/** Starfire 5-axis fiber-laser machine, capacitive head, AI and display settings. */

import { useId, useRef, useState } from 'preact/hooks';
import { CONTROLLERS } from '../engine/gcode.mjs';
import { EGYPT_MACHINE_PRESETS, STARFIRE_MODELS, defaultMachine } from '../engine/defaults.mjs';
import { LASER_POWERS_KW } from '../engine/materials.mjs';
import { bare } from '../state/format.mjs';
import { isInstalled, pickLocalFile } from '../state/host.mjs';
import {
  AI_PROVIDERS,
  getProviderMeta,
  isLocalEndpoint,
  readAiConfig,
  readAiKey,
  saveAiConfig,
  writeAiKey,
} from '../assistant/provider.mjs';
import { TWIN_SLOTS, parseStlBuffer } from '../view/twin-loader.mjs';
import { Choice, Notice, NumberField, Segmented, Select, Switch } from './controls.mjs';
import { html, useStore } from './h.mjs';

const SECTIONS = [['machine', 'Machine'], ['head', 'Laser Head'], ['ai', 'AI'], ['display', 'Display']];
export const isSettings = dialog => SECTIONS.some(([key]) => key === dialog);

function DigitalTwinMeshes() {
  const [{ twinMeshes = {} }, store] = useStore();
  const refs = useRef({});
  const loadStlBuffer = (slot, fileName, buffer) => {
    const parsed = parseStlBuffer(buffer);
    // Drop raw file bytes immediately after single parse so up to 25 MB is freed right away.
    const sizeStr = parsed.size.join(' \u00d7 ');
    const meta = { id: `${Date.now()}-${fileName}`, name: fileName, parsed, triangles: parsed.triangles, size: parsed.size };
    store.set({ twinMeshes: { ...store.get().twinMeshes, [slot]: meta } });
    store.toast(`Loaded ${fileName} (${parsed.triangles.toLocaleString()} tris, ${sizeStr} mm).`);
  };
  const onPick = async (slot, e) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    try {
      loadStlBuffer(slot, file.name, await file.arrayBuffer());
    } catch (err) {
      store.toast(err?.message || 'Could not parse STL mesh.');
    }
  };
  const triggerStl = async slot => {
    try {
      const picked = await pickLocalFile();
      if (!picked) return;
      if (picked.useInput) {
        refs.current[slot]?.click();
        return;
      }
      loadStlBuffer(slot, picked.name, picked.bytes);
    } catch (err) {
      store.toast(err?.message || 'Could not parse STL mesh.');
    }
  };
  const onClear = slot => {
    const next = { ...(store.get().twinMeshes ?? {}) };
    delete next[slot];
    store.set({ twinMeshes: next });
  };
  return html`
    <h3>Digital Twin STL Meshes</h3>
    <p class="hint">Load real CAD <code>.stl</code> files (binary or ASCII, max 25 MB) into the 3D viewport. Parsed once; raw file bytes are freed immediately.</p>
    <div class="rows">
      ${TWIN_SLOTS.map(slot => {
        const entry = twinMeshes[slot.id];
        return html`<div class="field" key=${slot.id}>
          <span>${slot.label}${entry ? ` — ${entry.name} (${entry.triangles.toLocaleString()} tris, ${entry.size.join('\u00d7')} mm)` : ''}</span>
          <div class="actions" style="gap:6px">
            <input type="file" accept=".stl" hidden ref=${el => { refs.current[slot.id] = el; }} onChange=${e => onPick(slot.id, e)} />
            <button type="button" class="button" onClick=${() => triggerStl(slot.id)}>${entry ? 'Replace .stl' : 'Load .stl'}</button>
            ${entry && html`<button type="button" class="button" onClick=${() => onClear(slot.id)}>Remove</button>`}
          </div>
        </div>`;
      })}
    </div>`;
}

function Machine() {
  const [{ machine }, store] = useStore();
  const set = patch => store.editMachine(patch);
  const field = (key, label, min, max, more) => html`<${NumberField} label=${label} value=${machine[key] ?? 0} min=${min} max=${max} onChange=${v => set({ [key]: v })} ...${more} />`;
  const post = CONTROLLERS[machine.controller] ?? CONTROLLERS.starfire;
  const word = machine.rotaryWord;
  const sf = { ...defaultMachine().starfire, ...machine.starfire };
  const setSf = patch => set({ starfire: { ...sf, ...patch } });
  const is3Axis = machine.kinematics === '3-axis';
  return html`
    <${Notice} level="info">${is3Axis
      ? html`Configured for a <strong>3-axis tube cutter</strong> (<strong>X/Y nozzle motion</strong> + ${word} rotary chuck only, <strong>no B bevel axis</strong>) with <strong>${machine.controller === 'fscut' ? 'FSCUT / CypCut' : 'Starfire CNC'}</strong>.`
      : html`Configured for a <strong>5-axis fiber-laser tube cutter</strong> (X/Y/Z linear head, B bevel axis, ${word} rotary chuck) with <strong>${machine.controller === 'fscut' ? 'FSCUT / CypCut' : 'Starfire CNC'}</strong>.`}</${Notice}>
    <h3>Machine Axes & Controller</h3>
    <${Choice} label="Axis mode" value=${is3Axis ? '3-axis' : '5-axis'}
      onChange=${kinematics => set({ kinematics, ...(kinematics === '3-axis' ? { bevelMode: 'vertical' } : {}) })}
      options=${[{ value: '5-axis', label: '5-Axis (X/Y/Z/A/B)' }, { value: '3-axis', label: '3-Axis (X/Y + Chuck)' }]} />
    ${is3Axis && html`<div class="rows">
      <${Switch} label="Emit Z height words" note="Turn off if capacitive height follower runs independently of G-code" checked=${machine.emitZ !== false} onChange=${emitZ => set({ emitZ })} />
    </div>`}
    <${Choice} label="Controller family" value=${machine.controller ?? 'starfire'}
      onChange=${controller => set({ controller, laserOn: '', laserOff: '', ...(controller === 'fscut' && sf.dwellMode === 'internal' ? { starfire: { ...sf, dwellMode: 'G04P' } } : {}) })}
      options=${[{ value: 'starfire', label: 'Starfire (.cnc)' }, { value: 'fscut', label: 'FSCUT / CypCut (.nc)' }]} />
    <h3>Egypt Shop-Floor Presets (6 m bar)</h3>
    <div class="actions" style="flex-wrap:wrap;gap:6px;margin-bottom:8px">
      ${EGYPT_MACHINE_PRESETS.map(preset => html`<button type="button" class="button" key=${preset.id} title=${preset.note}
        onClick=${() => {
          const nextSf = { ...sf, ...(preset.patch.starfire ?? {}) };
          if ((preset.patch.controller ?? machine.controller) === 'fscut' && nextSf.dwellMode === 'internal') nextSf.dwellMode = 'G04P';
          set({ ...preset.patch, starfire: nextSf });
          store.toast(`Applied ${preset.label}. Verify M-codes with laser OFF.`);
        }}>${preset.label}</button>`)}
    </div>
    <h3>Starfire Controller</h3>
    <${Select} label="Controller model" value=${sf.model} onChange=${model => setSf({ model })}
      options=${STARFIRE_MODELS.map(v => ({ value: v, label: v }))} />
    <${Choice} label="Laser source" value=${machine.laserPowerKw ?? 2} onChange=${laserPowerKw => set({ laserPowerKw: Number(laserPowerKw) })}
      options=${LASER_POWERS_KW.map(p => ({ value: p, label: `${p} kW` }))} />
    <${Choice} label="Feed mode" value=${sf.feedMode} onChange=${feedMode => setSf({ feedMode })}
      options=${[{ value: 'G94', label: 'G94 (units/min)' }, { value: 'G93', label: 'G93 (inverse time)' }]} />
    <${Choice} label="Pierce dwell" value=${sf.dwellMode} onChange=${dwellMode => setSf({ dwellMode })}
      options=${[{ value: 'G04P', label: 'G04 P' }, { value: 'G04X', label: 'G04 X' }, { value: 'internal', label: 'Internal (M07)' }].filter(o => machine.controller !== 'fscut' || o.value !== 'internal' || sf.dwellMode === 'internal')} />
    <${Choice} label="Program end" value=${sf.endCode} onChange=${endCode => setSf({ endCode })}
      options=${[{ value: 'M30', label: 'M30 (rewind)' }, { value: 'M02', label: 'M02 (end)' }]} />
    <div class="rows">
      <${Switch} label="Block numbers" note="Prefixes executable lines with N10, N20..." checked=${Boolean(sf.lineNumbers)} onChange=${lineNumbers => setSf({ lineNumbers })} />
      <${Switch} label="Emit G17 XY plane" note="Explicit plane word in modal setup" checked=${sf.g17 !== false} onChange=${g17 => setSf({ g17 })} />
      <${Switch} label="Cancel kerf compensation (G40)" note="Software kerf is already applied" checked=${sf.kerfCancel !== false} onChange=${kerfCancel => setSf({ kerfCancel })} />
      <${Switch} label="Emit S power word" note="Emits S0–S1000 before M07 (enable only if controller supports S)" checked=${Boolean(machine.emitPowerWord)} onChange=${emitPowerWord => set({ emitPowerWord })} />
    </div>
    ${!is3Axis && html`<h3>5-Axis Bevel Head (B axis)</h3>
    <${Choice} label="Bevel mode" value=${machine.bevelMode ?? 'vertical'} onChange=${bevelMode => set({ bevelMode })}
      options=${[{ value: 'vertical', label: 'Vertical (B0)' }, { value: 'normal', label: 'Miter bevel (B)' }]} />
    <p class="hint">${machine.bevelMode === 'normal'
      ? 'Tilts B into miter end cuts for weld-ready edges; blocks export if tilt exceeds the B limit.'
      : 'Locks head upright at Y0 B0 for maximum collision clearance.'}</p>
    <div class="rows">
      ${field('bevelLimit', 'B-axis limit', 0, 60, { kind: 'angle', note: 'Max safe tilt ± degrees', step: 1 })}
      ${field('headRadius', 'Nozzle envelope radius', 0, 80, { note: 'Used for bevel chuck-clearance check', step: 1 })}
      ${field('rapidB', 'B rapid speed', 90, 36000, { kind: 'turnRate' })}
    </div>`}
    ${is3Axis && html`<${Notice} level="warn">3-Axis mode emits <strong>X, Y</strong> nozzle moves and <strong>${word}</strong> chuck rotation only (<strong>no B bevel words</strong>). Miters and saddles cut outer silhouette vertically.</${Notice}>`}
    <h3>Chuck & Rotary Axis</h3>
    <${Choice} label="Chuck is on the" value=${machine.chuck} onChange=${chuck => set({ chuck })} options=${[{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]} />
    <div class="rows">
      ${field('chuckKeepOut', 'Chuck keep-out', 0, 500, { note: 'No cuts or tilted nozzle inside this zone', step: 5 })}
    </div>
    <${Choice} label="Rotary axis letter" value=${word} onChange=${rotaryWord => set({ rotaryWord })} options=${post.allowedRotaries.map(v => ({ value: v, label: v }))} />
    <${Choice} label="Rotary counts in" value=${machine.rotaryUnits} onChange=${rotaryUnits => set({ rotaryUnits })}
      options=${[{ value: 'deg', label: 'Degrees' }, { value: 'mm', label: 'Surface dist at max R' }]} />
    <${Switch} label="Reverse rotary direction" note=${`Turns ${word} the other way`} checked=${machine.rotaryReverse} onChange=${rotaryReverse => set({ rotaryReverse })} />
    <div class="rows">
      ${field('rotaryLimit', 'Rotary limit', 0, 36000, { kind: 'angle', note: 'Max rotary travel in degrees (0 = unlimited)', step: 90 })}
    </div>
    <${Switch} label="Unwind rotary between cuts" note="Returns rotary near 0° at safe height with laser off & B0" checked=${Boolean(machine.unwindRotary)} onChange=${unwindRotary => set({ unwindRotary })} />
    <h3>Travel & Speed</h3>
    <div class="rows">
      ${field('travelX', 'X travel', 100, 20000, { step: 50 })}
      ${field('travelY', 'Y travel', 10, 1000, { note: 'Centered around tube axis (±Y/2)', step: 10 })}
      ${field('rapidX', 'X rapid', 100, 60000, { kind: 'rate', step: 500 })}
      ${field('rapidA', `${word} rapid`, 90, 72000, { kind: 'turnRate' })}
      ${field('rapidZ', 'Z rapid', 100, 30000, { kind: 'rate', step: 500 })}
    </div>
    <h3>Leads</h3>
    <div class="rows">
      ${field('leadIn', 'Lead-in', 0, 30, { note: 'Pierces this far into waste', step: 0.25 })}
      ${field('overcut', 'Overcut', 0, 30, { note: 'Runs past start to close the cut', step: 0.25 })}
      ${field('leadOut', 'Lead-out', 0, 30, { note: 'Exits into waste after overcut (0 = off)', step: 0.25 })}
    </div>
    <h3>Laser, Height & Gas M-Codes (optional)</h3>
    <p class="hint">Leave blank to use Starfire defaults (${post.on} / ${post.off}). Paired ON/OFF codes are strictly verified before export.</p>
    <div class="rows">
      <label class="field"><span>Laser on code</span><input class="text-field mono" type="text" placeholder=${post.on} value=${machine.laserOn ?? ''} onInput=${e => set({ laserOn: e.currentTarget.value })} /></label>
      <label class="field"><span>Laser off code</span><input class="text-field mono" type="text" placeholder=${post.off} value=${machine.laserOff ?? ''} onInput=${e => set({ laserOff: e.currentTarget.value })} /></label>
      <label class="field"><span>Height follower on</span><input class="text-field mono" type="text" placeholder="e.g. M62 P0" value=${machine.heightOn ?? ''} onInput=${e => set({ heightOn: e.currentTarget.value })} /></label>
      <label class="field"><span>Height follower off</span><input class="text-field mono" type="text" placeholder="e.g. M63 P0" value=${machine.heightOff ?? ''} onInput=${e => set({ heightOff: e.currentTarget.value })} /></label>
      <label class="field"><span>Assist gas on</span><input class="text-field mono" type="text" placeholder="e.g. M10" value=${machine.gasOn ?? ''} onInput=${e => set({ gasOn: e.currentTarget.value })} /></label>
      <label class="field"><span>Assist gas off</span><input class="text-field mono" type="text" placeholder="e.g. M11" value=${machine.gasOff ?? ''} onInput=${e => set({ gasOff: e.currentTarget.value })} /></label>
    </div>
    <${DigitalTwinMeshes} />`;
}

/** Capacitive fiber-laser nozzle cycle: seek -> pierce height -> cut standoff. */
function HeadFigure({ head, units }) {
  const metal = 128;
  const nozzle = (x, up, tilt, lit) => html`<g transform=${`translate(${x} ${metal - up}) rotate(${tilt})`}>
    <path class="shell" d="M-8 -88H8V-38L6 -22H-6L-8 -38Z" />
    <path class="rail" d="M-6.5 -22H6.5V-17H-6.5Z" />
    <path class="brass" d="M-5.5 -17H5.5L2 -1H-2Z" />
    ${lit && html`<path class="arc" d=${`M0 0V${up + 3}`} />`}
  </g>`;
  const height = (x, up, value) => html`<g>
    <path class="ext" d=${`M${x - 36} ${metal - up}H${x - 5}`} />
    <path class="dim" d=${`M${x - 30} ${metal - up}V${metal}M${x - 33} ${metal - up}h6M${x - 33} ${metal}h6`} />
    <text class="num" x=${x - 37} y=${metal - up / 2 - 1}>${value}</text></g>`;
  return html`<svg class="head-figure" viewBox="0 0 372 172" role="img" aria-label="The capacitive fiber-laser nozzle finds the tube surface, lifts to pierce height, and lowers to cut standoff height.">
    <path class="metal" d=${`M6 ${metal}H366V${metal + 12}H6Z`} />
    ${nozzle(76, 3, 0, false)}${nozzle(206, 28, 0, true)}${nozzle(330, 12, 0, true)}
    ${height(206, 28, bare(head.pierceHeight, units))}${height(330, 12, bare(head.cutHeight, units))}
    ${[[76, 'Sense'], [206, 'Pierce'], [330, 'Cut']].map(([x, name], i) => html`<text class="step" x=${x} y="158">${i + 1}. ${name}</text>`)}
  </svg>`;
}

function Head() {
  const [{ machine }, store] = useStore();
  const { head, units } = machine;
  const set = patch => store.editHead(patch);
  const field = (key, label, min, max, more) => html`<${NumberField} label=${label} value=${head[key]} min=${min} max=${max} onChange=${v => set({ [key]: v })} ...${more} />`;
  const badPierce = head.pierceHeight < head.cutHeight;
  const badClear = head.clearance <= head.pierceHeight;
  const externalProbe = Boolean(head.touchOff && head.sensingMode !== 'internal');
  return html`
    <${HeadFigure} head=${head} units=${units} />
    ${badPierce && html`<${Notice} level="error">Pierce height must be at least cut height.</${Notice}>`}
    ${badClear && html`<${Notice} level="error">Clearance must be greater than pierce height.</${Notice}>`}
    <${Choice} label="Height sensing mode" value=${head.sensingMode ?? 'internal'} onChange=${sensingMode => set({ sensingMode, touchOff: sensingMode !== 'internal' })}
      options=${[{ value: 'internal', label: 'Internal (M07)' }, { value: 'capacitive', label: 'Capacitive (G38.2)' }, { value: 'switch', label: 'Switch (G38.2)' }]} />
    <div class="rows">
      ${externalProbe && field('switchTravel', 'Sensor offset', 0, 10, { note: 'Offset applied via G92 Z after seek', step: 0.1 })}
      ${externalProbe && field('probeFeed', 'Seek speed', 50, 3000, { kind: 'rate', step: 50 })}
      ${externalProbe && field('probeDistance', 'Search distance', 5, 300, { note: 'Alarms if surface is not found' })}
      ${field('pierceHeight', 'Pierce height', 0.5, 25, { step: 0.1 })}
      ${field('cutHeight', 'Cut standoff', 0.2, 10, { step: 0.1 })}
      ${field('plungeFeed', 'Pierce to cut speed', 50, 6000, { kind: 'rate' })}
      ${field('clearance', 'Clearance between cuts', 5, 150)}
      <${Switch} label="Follow tube contour in Z" note="Emits Z coordinates for square/rect corners and bevels" checked=${head.followHeight} onChange=${followHeight => set({ followHeight })} />
    </div>`;
}

function Assistant() {
  const [, store] = useStore();
  const keyId = useId();
  const urlId = useId();
  const modelId = useId();
  const initialCfg = readAiConfig();
  const [provider, setProvider] = useState(initialCfg.provider);
  const [protocol, setProtocol] = useState(initialCfg.protocol);
  const [baseUrl, setBaseUrl] = useState(initialCfg.baseUrl);
  const [model, setModel] = useState(initialCfg.model);
  const [key, setKey] = useState(readAiKey());
  const [shown, setShown] = useState(false);

  const meta = getProviderMeta(provider);
  const savedKey = readAiKey();
  const savedCfg = readAiConfig();
  const localHttpOk = isLocalEndpoint(baseUrl);
  const dirty = provider !== savedCfg.provider
    || protocol !== savedCfg.protocol
    || baseUrl.trim() !== savedCfg.baseUrl
    || model.trim() !== savedCfg.model
    || key.trim() !== savedKey;

  const pickProvider = nextId => {
    const nextMeta = getProviderMeta(nextId);
    setProvider(nextId);
    setProtocol(nextMeta.protocol);
    setBaseUrl(nextMeta.baseUrl);
    setModel(nextMeta.model);
  };

  const save = e => {
    e?.preventDefault();
    saveAiConfig({ provider, protocol, baseUrl: baseUrl.trim(), model: model.trim() });
    writeAiKey(key.trim());
    store.toast(`Saved ${meta.label} AI endpoint`);
  };

  const clearKey = () => {
    writeAiKey('');
    setKey('');
    store.toast('API key removed');
  };

  return html`
    <p class="hint">Common requests run offline on this device. For everything else, connect <strong>any</strong> OpenAI-compatible or Anthropic-compatible endpoint (OpenAI, OpenRouter, Gemini, Groq, DeepSeek, Claude, Ollama/LAN, or custom).</p>
    <form class="field" onSubmit=${save}>
      <${Choice} label="Provider" value=${provider} onChange=${pickProvider}
        options=${AI_PROVIDERS.map(p => ({ value: p.id, label: p.label }))} />
      <label for=${urlId}>Endpoint URL (Base URL)</label>
      <input id=${urlId} class="text-field mono" type="url" autocomplete="off" autocapitalize="off" spellcheck=${false}
        placeholder="https://openrouter.ai/api/v1" value=${baseUrl} onInput=${e => setBaseUrl(e.currentTarget.value)} />
      <label for=${modelId}>Model ID</label>
      <input id=${modelId} class="text-field mono" type="text" autocomplete="off" autocapitalize="off" spellcheck=${false}
        placeholder="gpt-4o-mini / gemini-2.5-flash / qwen2.5:7b" value=${model} onInput=${e => setModel(e.currentTarget.value)} />
      ${provider === 'custom' && html`<${Choice} label="API format" value=${protocol} onChange=${setProtocol}
        options=${[{ value: 'openai', label: 'OpenAI Chat (/chat/completions)' }, { value: 'anthropic', label: 'Anthropic Messages (/v1/messages)' }]} />`}
      <label for=${keyId}>API key ${meta.keyOptional || localHttpOk ? '(optional for local LAN)' : ''}</label>
      <input id=${keyId} class="text-field mono" type=${shown ? 'text' : 'password'} autocomplete="off" autocapitalize="off" spellcheck=${false}
        placeholder=${meta.placeholder} value=${key} onInput=${e => setKey(e.currentTarget.value)} />
      <${Switch} label="Show the key" checked=${shown} onChange=${setShown} />
      <div class="actions">
        ${savedKey && html`<button type="button" class="button danger" onClick=${clearKey}>Remove key</button>`}
        <button type="submit" class="button primary" disabled=${!baseUrl.trim() || !model.trim() || !dirty}>Save settings</button>
      </div>
    </form>
    <${Notice} level="info">${isInstalled ? 'Remote endpoints require HTTPS; plain HTTP is allowed only for localhost/LAN (e.g. Ollama). API keys stay in Android Keystore encrypted storage.' : 'In browser preview, API keys stay in memory only until you close the page.'}</${Notice}>`;
}

function Display() {
  const [{ theme, machine }, store] = useStore();
  return html`
    <${Choice} label="Units" value=${machine.units} onChange=${units => store.editMachine({ units })}
      options=${[{ value: 'mm', label: 'Millimetres' }, { value: 'in', label: 'Inches' }]} />
    <p class="hint">Used on screen and in the G-code.</p>
    <${Choice} label="Colours" value=${theme} onChange=${store.setTheme} options=${[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />`;
}

const BODIES = { machine: Machine, head: Head, ai: Assistant, display: Display };

export function Settings({ section }) {
  const [, store] = useStore();
  return html`
    <div class="sections"><${Segmented} label="Settings section" value=${section} onChange=${dialog => store.set({ dialog })}
      options=${SECTIONS.map(([value, label]) => ({ value, label }))} /></div>
    <${BODIES[section]} />`;
}
