/** Startup stability tests: host storage, store sanitization/boot, and TubeView lifecycle. */

import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  clearStorageNotice,
  getStorageStatus,
  isStorageFallback,
  loadLocal,
  saveLocal,
} from '../src/state/host.mjs';
import { createStore, sanitizeMachine } from '../src/state/store.mjs';
import { defaultJob, defaultMachine } from '../src/engine/defaults.mjs';
import { createPlan } from '../src/engine/plan.mjs';
import { TubeView } from '../src/view/tube-view.mjs';
import { Stage } from '../src/ui/stage.mjs';

const origLocalStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const origDocumentDesc = Object.getOwnPropertyDescriptor(globalThis, 'document');
const origRaf = globalThis.requestAnimationFrame;
const origCaf = globalThis.cancelAnimationFrame;

function installMockStorage(initial = {}, { failGet = false, failSet = false } = {}) {
  const data = new Map(Object.entries(initial));
  const writes = [];
  const mock = {
    getItem(k) {
      if (failGet) throw new Error('storage read failed');
      return data.has(k) ? data.get(k) : null;
    },
    setItem(k, v) {
      if (failSet) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      writes.push([k, v]);
      data.set(k, String(v));
    },
    removeItem(k) {
      data.delete(k);
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: mock,
  });
  return { data, writes, setFailSet(v) { failSet = v; }, setFailGet(v) { failGet = v; } };
}

function restoreGlobals() {
  if (origLocalStorageDesc) Object.defineProperty(globalThis, 'localStorage', origLocalStorageDesc);
  else delete globalThis.localStorage;
  if (origDocumentDesc) Object.defineProperty(globalThis, 'document', origDocumentDesc);
  else delete globalThis.document;
  if (origRaf === undefined) delete globalThis.requestAnimationFrame;
  else globalThis.requestAnimationFrame = origRaf;
  if (origCaf === undefined) delete globalThis.cancelAnimationFrame;
  else globalThis.cancelAnimationFrame = origCaf;
}

/** Minimal mock WebGL2 context + canvas + document so Three.js WebGLRenderer can initialize in Node. */
function createMockWebGLEnv({ failAfterPrograms = Infinity } = {}) {
  let shaderCount = 0;
  let programCount = 0;
  let rafSeq = 0;
  const rafQueue = new Map();
  const cancelledRafs = [];

  globalThis.requestAnimationFrame = fn => {
    const id = ++rafSeq;
    rafQueue.set(id, fn);
    return id;
  };
  globalThis.cancelAnimationFrame = id => {
    if (id) cancelledRafs.push(id);
    rafQueue.delete(id);
  };

  const make2dCanvas = () => ({
    width: 64,
    height: 64,
    style: {},
    getContext: () => ({
      beginPath() {},
      arc() {},
      fill() {},
      scale() {},
      fillRect() {},
      createRadialGradient: () => ({ addColorStop() {} }),
      set fillStyle(_) {},
    }),
  });

  globalThis.document = {
    createElement: tag => (tag === 'canvas' ? make2dCanvas() : { style: {}, addEventListener() {}, removeEventListener() {} }),
    addEventListener() {},
    removeEventListener() {},
  };

  const glMethods = {
    VERSION: 0x1f02,
    VENDOR: 0x1f00,
    RENDERER: 0x1f01,
    SHADING_LANGUAGE_VERSION: 0x8b8c,
    MAX_TEXTURE_SIZE: 0x0d33,
    MAX_CUBE_MAP_TEXTURE_SIZE: 0x851c,
    MAX_VERTEX_ATTRIBS: 0x8869,
    MAX_VERTEX_UNIFORM_VECTORS: 0x8dfb,
    MAX_FRAGMENT_UNIFORM_VECTORS: 0x8dfd,
    MAX_VARYING_VECTORS: 0x8dfc,
    MAX_TEXTURE_IMAGE_UNITS: 0x8872,
    MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8b4c,
    MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8b4d,
    MAX_SAMPLES: 0x8d57,
    MAX_COLOR_ATTACHMENTS: 0x8cdf,
    MAX_DRAW_BUFFERS: 0x8824,
    ACTIVE_ATTRIBUTES: 0x8b89,
    ACTIVE_UNIFORMS: 0x8b86,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    HIGH_FLOAT: 0x8df2,
    MEDIUM_FLOAT: 0x8df1,
    LOW_FLOAT: 0x8df0,
    HIGH_INT: 0x8df5,
    MEDIUM_INT: 0x8df4,
    LOW_INT: 0x8df3,
    CONTEXT_LOST_WEBGL: 0x9242,
    getParameter(p) {
      if (p === 0x1f02) return 'WebGL 2.0 (Mock)';
      if (p === 0x1f00 || p === 0x1f01 || p === 0x8b8c) return 'MockGL';
      if (p === 0x0d33 || p === 0x851c) return 4096;
      if (p === 0x8869 || p === 0x8872 || p === 0x8b4c || p === 0x8b4d) return 16;
      if (p === 0x8dfb || p === 0x8dfd || p === 0x8dfc) return 256;
      if (p === 0x8d57 || p === 0x8cdf || p === 0x8824) return 4;
      return 0;
    },
    getExtension: name => (name === 'WEBGL_lose_context' ? { loseContext() {}, restoreContext() {} } : {}),
    getSupportedExtensions: () => [],
    getContextAttributes: () => ({ alpha: true, antialias: true, depth: true, stencil: true }),
    getShaderPrecisionFormat: () => ({ rangeMin: 127, rangeMax: 127, precision: 23 }),
    isContextLost: () => false,
    createShader: () => ({ id: ++shaderCount }),
    createProgram: () => {
      programCount++;
      if (programCount > failAfterPrograms) throw new Error('Simulated GPU shader/program failure');
      return { id: programCount };
    },
    getShaderParameter: () => true,
    getProgramParameter: (prog, param) => (param === 0x8b82 ? true : 0),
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

  const listeners = new Map();
  const canvas = {
    width: 800,
    height: 600,
    clientWidth: 800,
    clientHeight: 600,
    style: {},
    ownerDocument: globalThis.document,
    getRootNode: () => globalThis.document,
    parentElement: { clientWidth: 800, clientHeight: 600 },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    setPointerCapture() {},
    getContext: type => (type === 'webgl2' || type === 'webgl' ? gl : null),
    dispatch(type, event = {}) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
    },
    listenerCount: type => listeners.get(type)?.size ?? 0,
  };

  return { canvas, listeners, rafQueue, cancelledRafs };
}

beforeEach(() => {
  clearStorageNotice();
});

afterEach(() => {
  clearStorageNotice();
  restoreGlobals();
});

test('host.mjs separates storage backend errors from JSON parse corruption and sticky fallback', () => {
  const storage = installMockStorage();
  assert.equal(saveLocal('jobs', [{ ok: true }]), true);
  assert.equal(isStorageFallback(), false);
  assert.deepEqual(getStorageStatus(), { fallback: false, corruptKeys: [] });

  // Simulate QuotaExceededError on setItem while getItem still works.
  storage.setFailSet(true);
  assert.equal(saveLocal('jobs', [{ ok: 2 }]), false);
  assert.equal(isStorageFallback(), true);

  // loadLocal succeeds on getItem, but MUST NOT clear storageFallback.
  const loaded = loadLocal('jobs', null);
  assert.deepEqual(loaded, [{ ok: true }]);
  assert.equal(isStorageFallback(), true);

  // Only a successful saveLocal clears storageFallback.
  storage.setFailSet(false);
  assert.equal(saveLocal('jobs', [{ ok: 3 }]), true);
  assert.equal(isStorageFallback(), false);

  // JSON.parse failure records corruptKeys WITHOUT triggering storageFallback.
  storage.data.set('tubecam.jobs', '{not valid json');
  const fallbackVal = loadLocal('jobs', null);
  assert.deepEqual(fallbackVal, [{ ok: 3 }]);
  assert.equal(isStorageFallback(), false);
  assert.deepEqual(getStorageStatus(), { fallback: false, corruptKeys: ['jobs'] });

  clearStorageNotice('jobs');
  assert.deepEqual(getStorageStatus(), { fallback: false, corruptKeys: [] });

  // Storage read exception triggers storageFallback = true.
  storage.setFailGet(true);
  assert.deepEqual(loadLocal('jobs', null), [{ ok: 3 }]);
  assert.equal(isStorageFallback(), true);
});

test('sanitizeMachine handles non-objects, invalid enums/numbers, and preserves head ordering', () => {
  const base = defaultMachine();
  assert.deepEqual(sanitizeMachine(null), base);
  assert.deepEqual(sanitizeMachine([]), base);
  assert.deepEqual(sanitizeMachine('bad'), base);
  assert.deepEqual(sanitizeMachine(42), base);

  const repaired = sanitizeMachine({
    controller: 'nonexistent',
    rotaryWord: 'Z',
    units: 'cm',
    chuck: 'center',
    rotaryUnits: 'radians',
    dwellUnits: 'hours',
    travelX: -100,
    rapidX: NaN,
    rapidA: Infinity,
    leadIn: -5,
    safeZ: 'bad',
    head: {
      touchOff: 'yes',
      probeFeed: 0,
      probeDistance: -10,
      switchTravel: -1,
      pierceHeight: NaN,
      cutHeight: 1.5,
      plungeFeed: -5,
      clearance: 15,
    },
    starfire: {
      model: 'SF-9999',
      feedMode: 'G95',
      dwellMode: 'bad',
      lineNumbers: 'true',
      endCode: 'M99',
      kerfCancel: 1,
    },
  });
  assert.equal(repaired.controller, base.controller);
  assert.equal(repaired.rotaryWord, base.rotaryWord);
  assert.equal(repaired.units, base.units);
  assert.equal(repaired.chuck, base.chuck);
  assert.equal(repaired.travelX, base.travelX);
  assert.equal(repaired.rapidX, base.rapidX);
  assert.equal(repaired.leadIn, base.leadIn);
  assert.equal(repaired.safeZ, base.safeZ);
  assert.equal(repaired.head.probeFeed, base.head.probeFeed);
  assert.equal(repaired.head.pierceHeight, base.head.pierceHeight);
  if (repaired.starfire) {
    assert.equal(repaired.starfire.model, 'SF-2100C');
    assert.equal(repaired.starfire.feedMode, 'G94');
    assert.equal(repaired.starfire.endCode, 'M30');
  }

  // Legacy plasma controller (grbl/grblhal/linuxcnc/mach) migrates smoothly to Starfire A-axis
  const migrated = sanitizeMachine({ controller: 'grbl', rotaryWord: 'Y', torchOn: 'M3', torchOff: 'M5' });
  assert.equal(migrated.controller, 'starfire');
  assert.equal(migrated.rotaryWord, 'A');
  assert.equal(migrated.laserOn, 'M3');
  assert.equal(migrated.laserOff, 'M5');

  // Preserve user-configured head height ordering so runChecks still catches it
  const ordered = sanitizeMachine({
    head: { pierceHeight: 1.0, cutHeight: 2.0, clearance: 1.0 },
  });
  assert.equal(ordered.head.pierceHeight, 1.0);
  assert.equal(ordered.head.cutHeight, 2.0);
  assert.equal(ordered.head.clearance, 1.0);
  const plan = createPlan(defaultJob(), ordered);
  assert.ok(plan.checks.some(c => c.level === 'error' && /Pierce height/.test(c.text)));
  assert.ok(plan.checks.some(c => c.level === 'error' && /Clearance/.test(c.text)));
});

test('createStore clean null boot has no bootNotice; corrupt storage sets bootNotice without clobbering', () => {
  // 1. Clean empty localStorage -> no bootNotice
  installMockStorage({});
  const cleanStore = createStore();
  assert.equal(cleanStore.get().bootNotice, null);
  assert.equal(cleanStore.get().theme, 'light');

  // 2. saveLocal('jobs', null) reset -> no bootNotice
  saveLocal('jobs', null);
  const resetStore = createStore();
  assert.equal(resetStore.get().bootNotice, null);

  // 3. Corrupt JSON in jobs & machine -> repairs cleanly, sets bootNotice, does NOT overwrite storage
  const storage = installMockStorage({
    'tubecam.jobs': '{broken json',
    'tubecam.machine': '"not-an-object"',
    'tubecam.theme': '"purple"',
  });
  const corruptStore = createStore();
  assert.ok(corruptStore.get().bootNotice, 'expected bootNotice for corrupt storage');
  assert.equal(corruptStore.get().jobs.length, 1);
  assert.equal(corruptStore.get().theme, 'light');
  assert.equal(storage.writes.length, 0, 'boot must not overwrite corrupt storage automatically');
  assert.equal(storage.data.get('tubecam.jobs'), '{broken json');

  // 4. Partially invalid jobs array keeps valid jobs and sets bootNotice
  const validJob = defaultJob();
  installMockStorage({
    'tubecam.jobs': JSON.stringify([validJob, { bad: true }, null]),
  });
  const partialStore = createStore();
  assert.ok(partialStore.get().bootNotice);
  assert.equal(partialStore.get().jobs.length, 1);
  assert.equal(partialStore.get().job.id, validJob.id);

  // 5. Partial job with missing/non-string id, name, or process is repaired with bootNotice
  installMockStorage({
    'tubecam.jobs': JSON.stringify([{ ...validJob, id: '', name: 42, process: 'bad' }]),
  });
  const repairedJobStore = createStore();
  assert.ok(repairedJobStore.get().bootNotice);
  assert.equal(typeof repairedJobStore.get().job.id, 'string');
  assert.ok(repairedJobStore.get().job.id.length > 0);
  assert.equal(typeof repairedJobStore.get().job.name, 'string');
  assert.ok(repairedJobStore.get().job.name.length > 0);
  assert.deepEqual(repairedJobStore.get().job.process, {});
});

test('createStore computes boot planFor in a single pass and guards openJob/removeJob', () => {
  const countLeftReads = target => {
    let reads = 0;
    const baseLeft = target.left;
    Object.defineProperty(target, 'left', {
      enumerable: true,
      get() {
        reads++;
        return baseLeft;
      },
    });
    return () => reads;
  };

  const baselineJob = defaultJob();
  const getBaselineReads = countLeftReads(baselineJob);
  createPlan(baselineJob, defaultMachine());
  const singlePlanReads = getBaselineReads();

  const savedJob = defaultJob();
  const getBootReads = countLeftReads(savedJob);

  installMockStorage({}, { failGet: true, failSet: true });
  saveLocal('jobs', [savedJob]);
  const beforeBoot = getBootReads();

  const store = createStore();
  assert.equal(getBootReads() - beforeBoot, singlePlanReads, 'boot should call planFor only once per saved job');

  // openJob guard on missing ID
  const beforeId = store.get().job.id;
  store.openJob('does-not-exist');
  assert.equal(store.get().job.id, beforeId);

  // removeJob cannot leave jobs empty
  store.removeJob(beforeId);
  assert.equal(store.get().jobs.length, 1);
  assert.notEqual(store.get().job.id, beforeId);
});

test('TubeView constructor throw disposes partial resources cleanly', () => {
  // 1. Fail immediately when canvas has no WebGL context
  const env1 = createMockWebGLEnv();
  env1.canvas.getContext = () => null;
  assert.throws(() => new TubeView(env1.canvas));

  // 2. Fail mid-constructor (after partial listeners were attached)
  const env2 = createMockWebGLEnv();
  const origAdd = env2.canvas.addEventListener.bind(env2.canvas);
  env2.canvas.addEventListener = (type, fn, opts) => {
    if (type === 'webglcontextlost') throw new Error('Simulated mid-constructor failure');
    return origAdd(type, fn, opts);
  };
  assert.throws(() => new TubeView(env2.canvas));
  assert.equal(env2.canvas.listenerCount('pointerdown'), 0);
  assert.equal(env2.canvas.listenerCount('webglcontextlost'), 0);
});

test('TubeView handles webglcontextlost/restored, openings=0 reuse, and idempotent dispose', () => {
  const env = createMockWebGLEnv();
  let lostCount = 0;
  let restoredCount = 0;
  let frames = 0;
  const view = new TubeView(env.canvas, {
    onContextLost: () => { lostCount++; },
    onContextRestored: () => { restoredCount++; },
    onFrame: () => { frames++; },
  });

  const noOpeningsJob = { ...defaultJob(), openings: [] };
  const plan = createPlan(noOpeningsJob, defaultMachine());
  view.setPlan(plan);
  assert.equal(view.pick.data, view.finished.outer, 'openings.length === 0 should reuse finished.outer for pick');

  view.resize();
  assert.ok(frames >= 1);

  // Schedule a RAF frame then trigger context loss
  assert.ok(env.rafQueue.size >= 1);
  let prevented = false;
  env.canvas.dispatch('webglcontextlost', {
    preventDefault() { prevented = true; },
  });
  assert.equal(prevented, true);
  assert.equal(view.contextLost, true);
  assert.equal(lostCount, 1);
  assert.equal(env.rafQueue.size, 0, 'pending RAF must be cancelled on context loss');

  // Tick while context is lost is a safe no-op
  const prevFrames = frames;
  view.setTime(0.1);
  assert.equal(frames, prevFrames);
  assert.equal(env.rafQueue.size, 0);

  // Restore context -> rebuilds environment, re-uploads plan, notifies handler, invalidates
  const oldEnv = view.scene.environment;
  env.canvas.dispatch('webglcontextrestored');
  assert.equal(view.contextLost, false);
  assert.equal(restoredCount, 1);
  assert.notEqual(view.scene.environment, oldEnv);
  assert.ok(env.rafQueue.size >= 1, 'restore should schedule a render frame');
  assert.equal(typeof Stage, 'function');

  // Execute queued RAF tick after restore and confirm render fires cleanly
  const beforeRestoreFrames = frames;
  for (const [id, fn] of [...env.rafQueue.entries()]) {
    env.rafQueue.delete(id);
    fn(16);
  }
  assert.ok(frames > beforeRestoreFrames, 'restored frame callback should render');

  // Dispose removes listeners and is idempotent
  view.dispose();
  assert.equal(view.disposed, true);
  assert.equal(env.canvas.listenerCount('pointerdown'), 0);
  assert.equal(env.canvas.listenerCount('webglcontextlost'), 0);
  assert.equal(env.canvas.listenerCount('webglcontextrestored'), 0);
  assert.doesNotThrow(() => view.dispose());
});
