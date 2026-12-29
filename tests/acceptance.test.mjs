/** End-to-end black-box acceptance tests for R1 (Starfire), R2 (Safety), and R3 (Startup & UI). */

import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { options as preactOptions, render } from 'preact';

import { defaultJob, defaultMachine, newEnd, newOpening } from '../src/engine/defaults.mjs';
import { createPlan, emitSafeGcode, programFor } from '../src/engine/plan.mjs';
import {
  GcodeSafetyError,
  dryRunProgram,
  validateBeforeEmit,
  validatePierceCutPairing,
} from '../src/engine/safety.mjs';
import {
  clearStorageNotice,
  getStorageStatus,
  isStorageFallback,
  loadLocal,
  saveLocal,
} from '../src/state/host.mjs';
import { createStore } from '../src/state/store.mjs';
import { TubeView } from '../src/view/tube-view.mjs';
import { html, StoreContext } from '../src/ui/h.mjs';
import { Stage } from '../src/ui/stage.mjs';
import { GcodePanel } from '../src/ui/gcode-panel.mjs';
import { Settings } from '../src/ui/settings.mjs';

const origStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const origDocDesc = Object.getOwnPropertyDescriptor(globalThis, 'document');
const origResizeObs = globalThis.ResizeObserver;
const origRaf = globalThis.requestAnimationFrame;
const origCaf = globalThis.cancelAnimationFrame;
const origPreactRaf = preactOptions.requestAnimationFrame;

function installMockStorage(initial = {}, { failGet = false, failSet = false } = {}) {
  const data = new Map(Object.entries(initial));
  const writes = [];
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: {
      getItem(k) {
        if (failGet) throw new Error('storage read failed');
        return data.has(k) ? data.get(k) : null;
      },
      setItem(k, v) {
        if (failSet) throw new Error('QuotaExceededError');
        writes.push([k, v]);
        data.set(k, String(v));
      },
      removeItem(k) {
        data.delete(k);
      },
    },
  });
  return { data, writes, setFailGet(v) { failGet = v; }, setFailSet(v) { failSet = v; } };
}

/** Minimal DOM + WebGL2 environment for mounting TubeView and Preact UI components in Node. */
function installDomWebGLEnv({ allowWebGL = true, failAfterPrograms = Infinity } = {}) {
  let rafSeq = 0;
  let shaderCount = 0;
  let programCount = 0;
  const rafQueue = new Map();
  const resizeObservers = [];

  globalThis.requestAnimationFrame = fn => {
    const id = ++rafSeq;
    rafQueue.set(id, fn);
    return id;
  };
  globalThis.cancelAnimationFrame = id => { rafQueue.delete(id); };

  class MockNode {
    constructor(nodeType, tagName = '') {
      this.nodeType = nodeType;
      this.tagName = tagName.toUpperCase();
      this.localName = tagName.toLowerCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attributes = new Map();
      this.listeners = new Map();
      this.style = {};
      this.dataset = {};
      this.clientWidth = 800;
      this.clientHeight = 600;
      this.scrollTop = 0;
      this._text = '';
      this.className = '';
      this.classList = {
        add: (...cls) => {
          const cur = new Set(this.className.split(/\s+/).filter(Boolean));
          for (const c of cls) cur.add(c);
          this.className = [...cur].join(' ');
        },
        remove: (...cls) => {
          const cur = new Set(this.className.split(/\s+/).filter(Boolean));
          for (const c of cls) cur.delete(c);
          this.className = [...cur].join(' ');
        },
      };
    }
    get parentElement() { return this.parentNode; }
    get firstChild() { return this.childNodes[0] ?? null; }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }
    get textContent() {
      if (this.nodeType === 3) return this._text;
      return this.childNodes.map(c => c.textContent).join('');
    }
    set textContent(v) {
      if (this.nodeType === 3) this._text = String(v ?? '');
      else this.childNodes = v ? [new MockText(String(v))] : [];
    }
    set data(v) { this._text = String(v ?? ''); }
    get data() { return this._text; }
    get ownerDocument() { return globalThis.document; }
    getRootNode() { return globalThis.document; }
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child.parentNode) child.parentNode.removeChild(child);
      const idx = this.childNodes.indexOf(ref);
      if (idx < 0) return this.appendChild(child);
      child.parentNode = this;
      this.childNodes.splice(idx, 0, child);
      return child;
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx >= 0) {
        this.childNodes.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }
    append(...nodes) {
      for (const n of nodes) this.appendChild(typeof n === 'string' ? new MockText(n) : n);
    }
    remove() { this.parentNode?.removeChild(this); }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'class') this.className = String(v);
      else if (k === 'value') this.value = v;
      else if (k === 'disabled') this.disabled = v !== false && v !== 'false';
      else if (k === 'checked') this.checked = Boolean(v);
    }
    removeAttribute(k) {
      this.attributes.delete(k);
      if (k === 'disabled') this.disabled = false;
    }
    getAttribute(k) { return this.attributes.get(k) ?? null; }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
    dispatchEvent(event) {
      for (const fn of [...(this.listeners.get(event.type) ?? [])]) fn(event);
    }
    setPointerCapture() {}
    scrollTo() {}
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; }
    queryAll(pred) {
      const out = [];
      const walk = node => {
        if (node.nodeType === 1 && pred(node)) out.push(node);
        for (const c of node.childNodes) walk(c);
      };
      walk(this);
      return out;
    }
  }

  class MockText extends MockNode {
    constructor(text) {
      super(3, '#text');
      this._text = text;
    }
  }

  const glMethods = {
    VERSION: 0x1f02, VENDOR: 0x1f00, RENDERER: 0x1f01, SHADING_LANGUAGE_VERSION: 0x8b8c,
    MAX_TEXTURE_SIZE: 0x0d33, MAX_CUBE_MAP_TEXTURE_SIZE: 0x851c, MAX_VERTEX_ATTRIBS: 0x8869,
    MAX_VERTEX_UNIFORM_VECTORS: 0x8dfb, MAX_FRAGMENT_UNIFORM_VECTORS: 0x8dfd, MAX_VARYING_VECTORS: 0x8dfc,
    MAX_TEXTURE_IMAGE_UNITS: 0x8872, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8b4c, MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8b4d,
    MAX_SAMPLES: 0x8d57, MAX_COLOR_ATTACHMENTS: 0x8cdf, MAX_DRAW_BUFFERS: 0x8824,
    COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82, FRAMEBUFFER_COMPLETE: 0x8cd5,
    HIGH_FLOAT: 0x8df2, MEDIUM_FLOAT: 0x8df1, LOW_FLOAT: 0x8df0,
    HIGH_INT: 0x8df5, MEDIUM_INT: 0x8df4, LOW_INT: 0x8df3,
    getParameter(p) {
      if (p === 0x1f02) return 'WebGL 2.0 (Mock)';
      if (p === 0x1f00 || p === 0x1f01 || p === 0x8b8c) return 'MockGL';
      if (p === 0x0d33 || p === 0x851c) return 4096;
      if (p === 0x8869 || p === 0x8872 || p === 0x8b4c || p === 0x8b4d) return 16;
      if (p === 0x8dfb || p === 0x8dfd || p === 0x8dfc) return 256;
      if (p === 0x8d57 || p === 0x8cdf || p === 0x8824) return 4;
      return 0;
    },
    getExtension: () => ({}),
    getSupportedExtensions: () => [],
    getContextAttributes: () => ({ alpha: true, antialias: true, depth: true, stencil: true }),
    getShaderPrecisionFormat: () => ({ rangeMin: 127, rangeMax: 127, precision: 23 }),
    isContextLost: () => false,
    createShader: () => ({ id: ++shaderCount }),
    createProgram: () => {
      programCount++;
      if (programCount > failAfterPrograms) throw new Error('Program creation failed');
      return { id: programCount };
    },
    getShaderParameter: () => true,
    getProgramParameter: (prog, p) => (p === 0x8b82 ? true : 0),
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    checkFramebufferStatus: () => 0x8cd5,
    createBuffer: () => ({}),
    createFramebuffer: () => ({}),
    createRenderbuffer: () => ({}),
    createTexture: () => ({}),
    createVertexArray: () => ({}),
    getUniformLocation: () => ({}),
    getAttribLocation: () => 0,
    getActiveUniform: () => ({ name: 'u', size: 1, type: 0x1406 }),
    getActiveAttrib: () => ({ name: 'a', size: 1, type: 0x1406 }),
    getUniformBlockIndex: () => 0,
  };
  const gl = new Proxy(glMethods, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'string' && prop === prop.toUpperCase()) return 0x0001;
      return () => {};
    },
  });

  const makeEl = tag => {
    const el = new MockNode(1, tag);
    if (tag === 'canvas') {
      el.width = 800;
      el.height = 600;
      el.getContext = type => {
        if (type === '2d') {
          return {
            beginPath() {}, arc() {}, fill() {}, scale() {}, fillRect() {},
            createRadialGradient: () => ({ addColorStop() {} }),
            set fillStyle(_) {},
          };
        }
        return allowWebGL && (type === 'webgl2' || type === 'webgl') ? gl : null;
      };
    }
    return el;
  };

  globalThis.document = {
    createElement: makeEl,
    createElementNS: (_ns, tag) => makeEl(tag),
    createTextNode: text => new MockText(text),
    addEventListener() {},
    removeEventListener() {},
  };

  globalThis.ResizeObserver = class {
    constructor(cb) { this.cb = cb; resizeObservers.push(this); }
    observe(target) { this.cb([{ target, contentRect: { width: 800, height: 600 } }]); }
    disconnect() {}
  };

  return { makeEl, rafQueue };
}

beforeEach(() => {
  clearStorageNotice();
});

afterEach(() => {
  clearStorageNotice();
  if (origStorageDesc) Object.defineProperty(globalThis, 'localStorage', origStorageDesc);
  else delete globalThis.localStorage;
  if (origDocDesc) Object.defineProperty(globalThis, 'document', origDocDesc);
  else delete globalThis.document;
  if (origResizeObs === undefined) delete globalThis.ResizeObserver;
  else globalThis.ResizeObserver = origResizeObs;
  if (origRaf === undefined) delete globalThis.requestAnimationFrame;
  else globalThis.requestAnimationFrame = origRaf;
  if (origCaf === undefined) delete globalThis.cancelAnimationFrame;
  else globalThis.cancelAnimationFrame = origCaf;
  preactOptions.requestAnimationFrame = origPreactRaf;
});

const starfireMachine = (patch = {}) => ({
  ...defaultMachine(),
  controller: 'starfire',
  rotaryWord: 'A',
  ...patch,
  starfire: { ...defaultMachine().starfire, ...(patch.starfire ?? {}) },
  head: { ...defaultMachine().head, ...(patch.head ?? {}) },
});

const jobWith = patch => ({
  ...defaultJob(),
  left: newEnd(),
  right: newEnd(),
  openings: [],
  ...patch,
});

// ---------- R1: Starfire .cnc & Legacy Controller Acceptance ----------

test('R1 acceptance: Starfire .cnc covers round/square/rect, miter/saddle/hole/slot, G94/G93, mm/in, dwell, lineNumbers, endCode, kerfCancel', () => {
  const cases = [
    {
      name: 'round miter+saddle+hole+slot G94 mm G04P M30 G40',
      job: defaultJob(),
      machine: starfireMachine(),
      expect: { units: 'G21', g40: true, feedMode: 'G94', dwell: /^G04 P/, end: 'M30', numbered: false },
    },
    {
      name: 'square miter+slot G94 in G04X M30 G40',
      job: jobWith({
        tube: { shape: 'square', od: 50, width: 50, height: 50, corner: 5, wall: 3, length: 260, material: 'mild' },
        left: { ...newEnd('miter'), angle: 30 },
        openings: [{ ...newOpening('slot', 130), length: 40, width: 14 }],
      }),
      machine: starfireMachine({ units: 'in', starfire: { model: 'SF-2100S', feedMode: 'G94', dwellMode: 'G04X' } }),
      expect: { units: 'G20', g40: true, feedMode: 'G94', dwell: /^G04 X/, end: 'M30', numbered: false },
    },
    {
      name: 'rect miter+hole+slot G93 mm internal N-lines M02 no-G40',
      job: jobWith({
        tube: { shape: 'rect', od: 60, width: 60, height: 40, corner: 6, wall: 3, length: 300, material: 'stainless' },
        right: { ...newEnd('miter'), angle: 45 },
        openings: [
          { ...newOpening('hole', 110), size: 16 },
          { ...newOpening('slot', 180), length: 36, width: 12 },
        ],
      }),
      machine: starfireMachine({
        starfire: { model: 'SF-2300S', feedMode: 'G93', dwellMode: 'internal', lineNumbers: true, endCode: 'M02', kerfCancel: false },
      }),
      expect: { units: 'G21', g40: false, feedMode: 'G93', dwell: null, end: 'M02', numbered: true },
    },
  ];

  for (const c of cases) {
    const plan = createPlan(c.job, c.machine);
    const out = emitSafeGcode(plan);
    assert.equal(out.extension, 'cnc', c.name);
    assert.equal(out.validation.ok, true, c.name);

    const rawLines = out.lines.map(l => l.text);
    const execLines = rawLines.filter(l => !l.startsWith('('));
    const bare = execLines.map(l => l.replace(/^N\d+\s+/, ''));

    assert.equal(bare[0], `${c.expect.units} G90 G17${c.expect.g40 ? ' G40' : ''} G94`, `${c.name} setup`);
    assert.ok(bare.includes('G54'), `${c.name} G54`);
    assert.ok(bare.includes('M07') && bare.includes('M08'), `${c.name} M07/M08`);
    assert.equal(bare.at(-1), c.expect.end, `${c.name} endCode`);
    assert.equal(bare.includes('G93'), c.expect.feedMode === 'G93', `${c.name} feedMode`);
    if (c.expect.dwell) assert.ok(bare.some(l => c.expect.dwell.test(l)), `${c.name} dwell`);
    else assert.ok(!bare.some(l => /^G0?4\b/.test(l)), `${c.name} internal dwell omits G04`);

    if (c.expect.numbered) {
      assert.ok(execLines.every((l, i) => l.startsWith(`N${(i + 1) * 10} `)), `${c.name} line numbers`);
      assert.ok(rawLines.some(l => l.startsWith('(') && !/^N\d+/.test(l)), `${c.name} comments unnumbered`);
    } else {
      assert.ok(!execLines.some(l => /^N\d+\s/.test(l)), `${c.name} no line numbers`);
    }
  }
});

test('R1 acceptance: Starfire-only 5-axis rejects legacy controllers and supports A/C rotary with bevel mode', () => {
  for (const legacy of ['grbl', 'grblhal', 'linuxcnc', 'mach']) {
    const plan = createPlan(defaultJob(), { ...defaultMachine(), controller: legacy });
    assert.throws(() => emitSafeGcode(plan), GcodeSafetyError, `must reject legacy controller ${legacy}`);
  }
  const cAxis = createPlan(defaultJob(), starfireMachine({ rotaryWord: 'C', bevelMode: 'vertical' }));
  assert.equal(emitSafeGcode(cAxis).validation.ok, true);
  assert.ok(emitSafeGcode(cAxis).lines.some(l => /\bC-?\d/.test(l.text)));
});

// ---------- R2: Deterministic Safety Rejection ----------

test('R2 acceptance: emitSafeGcode / validateBeforeEmit reject bounds, feed/kerf, and torch M-code defects', () => {
  const badPlans = [
    ['travelX exceeded', defaultJob(), starfireMachine({ travelX: 200 })],
    ['left chuckKeepOut', jobWith({ left: newEnd('none'), openings: [{ ...newOpening('hole', 25), size: 12 }] }), starfireMachine({ chuck: 'left', chuckKeepOut: 60 })],
    ['right chuckKeepOut', jobWith({ right: newEnd('none'), openings: [{ ...newOpening('hole', 315), size: 12 }] }), starfireMachine({ chuck: 'right', chuckKeepOut: 60 })],
    ['rotaryLimit exceeded', defaultJob(), starfireMachine({ rotaryLimit: 360, unwindRotary: false })],
    ['feed too low', jobWith({ process: { feed: 50 } }), starfireMachine()],
    ['feed NaN', jobWith({ process: { feed: NaN } }), starfireMachine()],
    ['kerf too large', jobWith({ process: { kerf: 8 } }), starfireMachine()],
    ['kerf collapse', jobWith({ openings: [{ ...newOpening('hole', 120), size: 2 }], process: { kerf: 2 } }), starfireMachine()],
    ['duplicate torchOn/Off', defaultJob(), starfireMachine({ torchOn: 'M07', torchOff: 'M07' })],
    ['control char in torchOn', defaultJob(), starfireMachine({ torchOn: 'M07\rM08' })],
  ];

  for (const [label, job, machine] of badPlans) {
    const plan = createPlan(job, machine);
    const preview = programFor(plan);
    assert.equal(preview.validation.ok, false, `${label}: preview validation must fail`);
    assert.throws(() => emitSafeGcode(plan), GcodeSafetyError, `${label}: emitSafeGcode must throw`);
    assert.equal(validateBeforeEmit(plan, preview, { strict: true }).ok, false, `${label}: validateBeforeEmit must fail`);
  }

  // Unpaired M-code check
  const m = starfireMachine();
  assert.equal(
    validatePierceCutPairing(['G21 G90 G40 G94', 'G54', 'M08', 'G0 Z15.000', 'G0 X10.000 A0.000', 'M07', 'G1 X20.000 F1000.0', 'M30'], m).ok,
    false,
  );
});

test('R2 acceptance: dryRunProgram rejects NaN, non-ASCII, missing F, G91 active, and motion after M30', () => {
  const plan = createPlan(defaultJob(), starfireMachine({
    head: { ...defaultMachine().head, touchOff: true, sensingMode: 'capacitive' },
  }));
  const validLines = emitSafeGcode(plan).lines.map(l => l.text);

  const mutations = [
    ['NaN coord', validLines.map(l => (l.startsWith('G0 X') ? 'G0 XNaN A0.000' : l))],
    ['non-ASCII', [...validLines.slice(0, -1), '(bad \u00b0)', 'M30']],
    ['missing F', validLines.map(l => (/^G1 .*X/.test(l) ? l.replace(/\s+F[\d.]+/, '') : l))],
    ['G91 left active', validLines.map(l => (l === 'G90' ? '(omitted G90)' : l))],
    ['motion after M30', [...validLines, 'G0 X5.000']],
  ];

  for (const [label, lines] of mutations) {
    const res = dryRunProgram(plan, { lines, extension: 'cnc' });
    assert.equal(res.ok, false, `${label} must fail dryRunProgram`);
    assert.ok(res.errors.length >= 1, `${label} must report errors`);
  }
});

// ---------- R3: Startup Stability & UI Wiring ----------

test('R3 acceptance: host fallback/corruption separation and store clean vs corrupt boot recovery', () => {
  const storage = installMockStorage();
  assert.equal(saveLocal('jobs', [defaultJob()]), true);
  assert.equal(isStorageFallback(), false);

  storage.setFailSet(true);
  assert.equal(saveLocal('jobs', [defaultJob()]), false);
  assert.equal(isStorageFallback(), true);
  loadLocal('jobs', null);
  assert.equal(isStorageFallback(), true, 'loadLocal must not clear fallback');

  storage.setFailSet(false);
  assert.equal(saveLocal('jobs', [defaultJob()]), true);
  assert.equal(isStorageFallback(), false);

  storage.data.set('tubecam.machine', '{bad');
  loadLocal('machine', null);
  assert.equal(isStorageFallback(), false);
  assert.deepEqual(getStorageStatus().corruptKeys, ['machine']);
  clearStorageNotice('machine');

  // Clean null boot must not emit bootNotice
  installMockStorage({});
  assert.equal(createStore().get().bootNotice, null);

  // Corrupt machine & jobs recovers cleanly with bootNotice and without overwriting raw data
  const corrupt = installMockStorage({
    'tubecam.machine': '{bad-json',
    'tubecam.jobs': '[{"bad":true}]',
  });
  const recovered = createStore();
  assert.ok(recovered.get().bootNotice);
  assert.equal(recovered.get().jobs.length, 1);
  assert.equal(corrupt.writes.length, 0);
});

test('R3 acceptance: TubeView constructor cleanup, Stage context-loss/bootNotice, GcodePanel & Settings Starfire UI', async () => {
  preactOptions.requestAnimationFrame = fn => setTimeout(fn, 0);
  const flushEffects = async (rafQueue) => {
    for (let pass = 0; pass < 4; pass++) {
      await new Promise(resolve => setTimeout(resolve, 10));
      if (rafQueue?.size) {
        for (const [id, fn] of [...rafQueue.entries()]) {
          rafQueue.delete(id);
          fn(performance.now());
        }
      }
    }
  };

  // 1. TubeView constructor throw cleans up listeners and disposes cleanly
  const failEnv = installDomWebGLEnv();
  const failCanvas = failEnv.makeEl('canvas');
  const origAddListener = failCanvas.addEventListener.bind(failCanvas);
  failCanvas.addEventListener = (type, fn, opts) => {
    if (type === 'webglcontextlost') throw new Error('Simulated listener failure');
    return origAddListener(type, fn, opts);
  };
  assert.throws(() => new TubeView(failCanvas));
  assert.equal(failCanvas.listeners.get('pointerdown')?.size ?? 0, 0);
  assert.equal(failCanvas.listeners.get('webglcontextlost')?.size ?? 0, 0);

  // 2. Stage mounts cleanly, handles bootNotice toast, webglcontextlost, and webglcontextrestored
  const env = installDomWebGLEnv();
  installMockStorage({ 'tubecam.machine': '{broken' });
  const store = createStore();
  assert.ok(store.get().bootNotice, 'precondition: corrupt store has bootNotice');

  let paused = 0;
  const player = {
    pause() { paused++; },
    subscribe() { return () => {}; },
  };

  const root = env.makeEl('div');
  render(html`<${StoreContext.Provider} value=${store}><${Stage} player=${player} /></${StoreContext.Provider}>`, root);
  await flushEffects(env.rafQueue);
  assert.equal(store.get().bootNotice, null, 'Stage clears bootNotice after showing toast');
  assert.ok(store.get().toast?.text, 'Stage displays bootNotice toast');

  const canvas = root.queryAll(n => n.localName === 'canvas')[0];
  assert.ok(canvas, 'Stage mounted canvas');
  canvas.dispatchEvent({ type: 'webglcontextlost', preventDefault() {} });
  assert.equal(paused, 1, 'Stage pauses playback on context loss');
  render(html`<${StoreContext.Provider} value=${store}><${Stage} player=${player} /></${StoreContext.Provider}>`, root);
  await flushEffects(env.rafQueue);
  assert.ok(root.queryAll(n => n.localName === 'p' && /paused by the device/i.test(n.textContent)).length === 1);

  canvas.dispatchEvent({ type: 'webglcontextrestored' });
  render(html`<${StoreContext.Provider} value=${store}><${Stage} player=${player} /></${StoreContext.Provider}>`, root);
  await flushEffects(env.rafQueue);
  assert.equal(root.queryAll(n => n.localName === 'p' && /paused by the device/i.test(n.textContent)).length, 0);
  render(null, root);
  await flushEffects(env.rafQueue);

  // 3. Stage renders fallback message when WebGL fails at startup
  const noGlEnv = installDomWebGLEnv({ allowWebGL: false });
  installMockStorage({});
  const cleanStore = createStore();
  const failRoot = globalThis.document.createElement('div');
  render(html`<${StoreContext.Provider} value=${cleanStore}><${Stage} player=${player} /></${StoreContext.Provider}>`, failRoot);
  await flushEffects(noGlEnv.rafQueue);
  assert.ok(failRoot.queryAll(n => n.localName === 'p' && /could not start 3D graphics/i.test(n.textContent)).length === 1);
  render(null, failRoot);
  await flushEffects(noGlEnv.rafQueue);

  // 4. Settings & GcodePanel Starfire UI smoke test
  const uiEnv = installDomWebGLEnv();
  installMockStorage({});
  const uiStore = createStore();
  uiStore.editMachine({ controller: 'starfire', rotaryWord: 'A' });

  const settingsRoot = globalThis.document.createElement('div');
  render(html`<${StoreContext.Provider} value=${uiStore}><${Settings} section="machine" /></${StoreContext.Provider}>`, settingsRoot);
  await flushEffects(uiEnv.rafQueue);
  assert.ok(settingsRoot.queryAll(n => n.localName === 'h3' && /Starfire/i.test(n.textContent)).length === 1);
  const sfSelects = settingsRoot.queryAll(n => n.localName === 'select');
  assert.ok(sfSelects.some(s => s.queryAll(o => o.localName === 'option' && o.textContent === 'SF-2200S').length === 1));
  render(null, settingsRoot);
  await flushEffects(uiEnv.rafQueue);

  const gcodeRoot = globalThis.document.createElement('div');
  render(html`<${StoreContext.Provider} value=${uiStore}><${GcodePanel} /></${StoreContext.Provider}>`, gcodeRoot);
  await flushEffects(uiEnv.rafQueue);
  const saveBtn = gcodeRoot.queryAll(n => n.localName === 'button' && /Save \.cnc/.test(n.textContent))[0];
  assert.ok(saveBtn && !saveBtn.disabled, 'Save .cnc enabled for valid Starfire program');

  // Corrupt travelX -> Save .cnc becomes disabled
  uiStore.editMachine({ travelX: 100 });
  render(html`<${StoreContext.Provider} value=${uiStore}><${GcodePanel} /></${StoreContext.Provider}>`, gcodeRoot);
  await flushEffects(uiEnv.rafQueue);
  const blockedSave = gcodeRoot.queryAll(n => n.localName === 'button' && /Save \.cnc/.test(n.textContent))[0];
  assert.ok(blockedSave && blockedSave.disabled, 'Save .cnc disabled when safety validation fails');
  render(null, gcodeRoot);
  await flushEffects(uiEnv.rafQueue);
});
