/** Gate 2 challenger regression tests covering extreme Starfire configs, safety/injection edges, and startup resilience. */

import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import { CONTROLLERS, defaultJob, defaultMachine, newEnd, newOpening } from '../src/engine/defaults.mjs';
import { createPlan, emitSafeGcode } from '../src/engine/plan.mjs';
import { writeGcode } from '../src/engine/gcode.mjs';
import { GcodeSafetyError, validateBeforeEmit } from '../src/engine/safety.mjs';
import { clearStorageNotice, isStorageFallback, loadLocal, saveLocal } from '../src/state/host.mjs';
import { createStore } from '../src/state/store.mjs';
import { fileName } from '../src/ui/gcode-panel.mjs';

const origStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

function installMockStorage(initial = {}, { failSet = false } = {}) {
  const data = new Map(Object.entries(initial));
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: {
      getItem: k => (data.has(k) ? data.get(k) : null),
      setItem: (k, v) => {
        if (failSet) {
          const e = new Error('QuotaExceededError');
          e.name = 'QuotaExceededError';
          throw e;
        }
        data.set(k, String(v));
      },
      removeItem: k => data.delete(k),
    },
  });
  return { setFailSet(v) { failSet = v; } };
}

beforeEach(() => {
  clearStorageNotice();
});

afterEach(() => {
  clearStorageNotice();
  if (origStorageDesc) Object.defineProperty(globalThis, 'localStorage', origStorageDesc);
  else delete globalThis.localStorage;
});

test('challenger: Starfire 5-axis handles 10mm and 600mm extremes across units, rotary A/C, safeZ, and options', () => {
  const configs = [
    {
      tube: { shape: 'round', od: 10, width: 10, height: 10, corner: 1, wall: 1, length: 120, material: 'mild' },
      mate: 20,
      feed: 100,
      units: 'in',
      rotaryWord: 'A',
      rotaryUnits: 'mm',
      safeZ: -5,
    },
    {
      tube: { shape: 'round', od: 600, width: 600, height: 600, corner: 10, wall: 10, length: 2500, material: 'mild' },
      mate: 600,
      feed: 20000,
      units: 'in',
      rotaryWord: 'C',
      rotaryUnits: 'deg',
      safeZ: 50,
    },
    {
      tube: { shape: 'rect', od: 400, width: 400, height: 100, corner: 1, wall: 4, length: 2000, material: 'mild' },
      mate: 500,
      feed: 20000,
      units: 'in',
      rotaryWord: 'C',
      rotaryUnits: 'mm',
      safeZ: null,
    },
    {
      tube: { shape: 'square', od: 10, width: 10, height: 10, corner: 0.5, wall: 1, length: 120, material: 'mild' },
      mate: 20,
      feed: 100,
      units: 'mm',
      rotaryWord: 'A',
      rotaryUnits: 'deg',
      safeZ: 0,
    },
  ];

  for (const cfg of configs) {
    const job = {
      ...defaultJob(),
      name: 'Evil\nG0 X999\r(nested)\x00Part',
      tube: cfg.tube,
      left: { ...newEnd('miter'), angle: 30 },
      right: { ...newEnd('saddle'), mate: cfg.mate, fit: 'outside' },
      openings: [
        { ...newOpening('hole', Math.round(cfg.tube.length * 0.4)), size: Math.max(4, Math.min(cfg.tube.height * 0.4, 20)) },
        { ...newOpening('slot', Math.round(cfg.tube.length * 0.65)), length: 16, width: Math.max(4, Math.min(cfg.tube.height * 0.4, 14)) },
      ],
      process: { feed: cfg.feed, kerf: 0.8, pierceDelay: 0.4 },
    };
    const machine = {
      ...defaultMachine(),
      controller: 'starfire',
      units: cfg.units,
      rotaryWord: cfg.rotaryWord,
      rotaryUnits: cfg.rotaryUnits,
      safeZ: cfg.safeZ,
      starfire: {
        model: 'SF-2200S',
        feedMode: 'G94',
        dwellMode: 'internal',
        lineNumbers: true,
        endCode: 'M30',
        kerfCancel: false,
      },
    };
    const out = emitSafeGcode(createPlan(job, machine));
    assert.equal(out.validation.ok, true);
    assert.equal(out.extension, 'cnc');
    assert.ok(!out.lines.some(l => [...l.text].some(ch => {
      const c = ch.charCodeAt(0);
      return c < 0x20 || c > 0x7e;
    })));
  }
});

test('challenger: rejects G-code / motion injection inside custom laser/height/gas M-code fields', () => {
  const job = defaultJob();

  // Valid multi-token Starfire M-codes pass.
  const valid = createPlan(job, { ...defaultMachine(), laserOn: 'M7', laserOff: 'M9', heightOn: 'M62 P0', heightOff: 'M63 P0' });
  assert.equal(emitSafeGcode(valid).validation.ok, true);

  const injectedMachines = [
    { laserOn: 'M07 G0 X9999' },
    { laserOn: 'M07 M30' },
    { laserOff: 'M08 G91' },
    { laserOn: 'M07 (comment)' },
    { heightOn: 'M62 G0 X9999', heightOff: 'M63 P0' },
    { gasOn: 'M10;G0 X1', gasOff: 'M11' },
  ];
  for (const patch of injectedMachines) {
    const plan = createPlan(job, { ...defaultMachine(), controller: 'starfire', ...patch });
    assert.throws(
      () => emitSafeGcode(plan),
      GcodeSafetyError,
      `Expected GcodeSafetyError for injected M-code: ${JSON.stringify(patch)}`,
    );
  }
});

test('challenger: rejects thcOn configured without matching thcOff', () => {
  const plan = createPlan(defaultJob(), {
    ...defaultMachine(),
    controller: 'starfire',
    thcOn: 'M62 P0',
    thcOff: '',
  });
  assert.throws(
    () => emitSafeGcode(plan),
    GcodeSafetyError,
    'thcOn without thcOff leaves THC active during rapid travel and probing',
  );
});

test('challenger: dry-run and pairing reject trailing motion on M30 or G92 lines', () => {
  const plan = createPlan(defaultJob(), {
    ...defaultMachine(),
    head: { ...defaultMachine().head, touchOff: true, sensingMode: 'capacitive' },
  });
  const baseLines = writeGcode(plan).lines.map(l => ({ ...l }));

  const m30Idx = baseLines.findIndex(l => l.text === 'M30');
  assert.ok(m30Idx > 0);
  const m30Attack = baseLines.map((l, i) => (i === m30Idx ? { ...l, text: 'M30 G0 X100' } : l));
  assert.equal(
    validateBeforeEmit(plan, { lines: m30Attack, extension: 'cnc' }, { strict: true }).ok,
    false,
    'M30 with trailing G0 X100 on the same line must be rejected',
  );

  const g92Idx = baseLines.findIndex(l => l.text.startsWith('G92 '));
  assert.ok(g92Idx > 0);
  const g92Attack = baseLines.map((l, i) => (i === g92Idx ? { ...l, text: 'G92 Z0 G1 X100' } : l));
  assert.equal(
    validateBeforeEmit(plan, { lines: g92Attack, extension: 'cnc' }, { strict: true }).ok,
    false,
    'G92 with trailing G1 X100 on the same line must be rejected',
  );
});

test('challenger: createStore sanitizes non-string job.name so GcodePanel fileName never throws TypeError', () => {
  for (const badName of [42, null, { nested: true }]) {
    clearStorageNotice();
    installMockStorage({
      'tubecam.jobs': JSON.stringify([
        {
          id: 'j-bad-name',
          name: badName,
          tube: defaultJob().tube,
          left: newEnd(),
          right: newEnd(),
          openings: [],
        },
      ]),
    });
    const store = createStore();
    const { job } = store.get();
    assert.equal(typeof job.name, 'string', `job.name should be sanitized to string (was ${JSON.stringify(badName)})`);
    assert.doesNotThrow(() => fileName(job, 'cnc'));
  }
});

test('challenger: createStore resists prototype pollution and host recovers from QuotaExceededError', () => {
  const ls = installMockStorage({
    'tubecam.machine': '{"__proto__":{"polluted":true},"controller":"starfire","head":{"__proto__":{"polluted":true}}}',
    'tubecam.jobs': '[123, "str", []]',
  });
  const store = createStore();
  assert.equal(({}).polluted, undefined);
  assert.ok(store.get().bootNotice);

  assert.equal(saveLocal('machine', { ok: 1 }), true);
  ls.setFailSet(true);
  assert.equal(saveLocal('machine', { ok: 2 }), false);
  assert.equal(isStorageFallback(), true);
  assert.deepEqual(loadLocal('machine', null), { ok: 1 });
  assert.equal(isStorageFallback(), true);
  ls.setFailSet(false);
  assert.equal(saveLocal('machine', { ok: 3 }), true);
  assert.equal(isStorageFallback(), false);
});

test('challenger: only Starfire and FSCUT controllers are registered in CONTROLLERS', () => {
  assert.deepEqual(Object.keys(CONTROLLERS), ['starfire', 'fscut']);
  assert.equal(CONTROLLERS.starfire.extension, 'cnc');
  assert.equal(CONTROLLERS.fscut.extension, 'nc');
});
