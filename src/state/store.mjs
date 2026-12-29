/** App state: the job with undo, Starfire 5-axis laser machine, and what is on screen. */

import { createPlan } from '../engine/plan.mjs';
import {
  BEVEL_MODES,
  CONTROLLERS,
  MACHINE_KINEMATICS,
  STARFIRE_DWELL_MODES,
  STARFIRE_END_CODES,
  STARFIRE_FEED_MODES,
  STARFIRE_MODELS,
  STARFIRE_SENSING_MODES,
  blankJob,
  defaultJob,
  defaultMachine,
  newId,
  newOpening,
} from '../engine/defaults.mjs';
import { LASER_POWERS_KW } from '../engine/materials.mjs';
import { fitTube } from '../engine/limits.mjs';
import { length } from './format.mjs';
import { getStorageStatus, loadLocal, saveLocal } from './host.mjs';

const HISTORY = 60;
const MERGE_MS = 900;

const planFor = (job, machine) => createPlan(job, machine, mm => length(mm, machine.units));

const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isPos = v => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isNonNeg = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isFin = v => typeof v === 'number' && Number.isFinite(v);
const isBool = v => typeof v === 'boolean';
const isStr = v => typeof v === 'string';

const STARFIRE_MODEL_SET = new Set(STARFIRE_MODELS);
const STARFIRE_FEED_SET = new Set(STARFIRE_FEED_MODES);
const STARFIRE_DWELL_SET = new Set(STARFIRE_DWELL_MODES);
const STARFIRE_END_SET = new Set(STARFIRE_END_CODES);
const STARFIRE_SENSING_SET = new Set(STARFIRE_SENSING_MODES);
const BEVEL_MODE_SET = new Set(BEVEL_MODES);
const KINEMATICS_SET = new Set(MACHINE_KINEMATICS);

function sanitizeMachineWithStatus(raw) {
  const base = defaultMachine();
  let repaired = false;
  if (!isPlainObject(raw)) {
    repaired = raw !== undefined;
    raw = {};
  }
  const pick = (obj, key, fallback, valid) => {
    const v = obj[key];
    if (v === undefined) return fallback;
    if (valid(v)) return v;
    repaired = true;
    return fallback;
  };

  // Migrate legacy non-Starfire controllers smoothly to Starfire.
  const controller = pick(raw, 'controller', base.controller, v => typeof v === 'string' && Object.hasOwn(CONTROLLERS, v));
  const post = CONTROLLERS[controller];
  const rotaryWord = pick(raw, 'rotaryWord', post.rotary, v => typeof v === 'string' && post.allowedRotaries.includes(v));

  let rawHead = raw.head;
  if (rawHead !== undefined && !isPlainObject(rawHead)) {
    repaired = true;
    rawHead = {};
  } else {
    rawHead = rawHead ?? {};
  }

  // Preserve user-configured head height ordering (e.g. pierceHeight < cutHeight) so checks still flag it.
  const head = {
    touchOff: pick(rawHead, 'touchOff', base.head.touchOff, isBool),
    sensingMode: pick(rawHead, 'sensingMode', base.head.sensingMode, v => STARFIRE_SENSING_SET.has(v)),
    followHeight: pick(rawHead, 'followHeight', base.head.followHeight, isBool),
    switchTravel: pick(rawHead, 'switchTravel', base.head.switchTravel, isNonNeg),
    probeFeed: pick(rawHead, 'probeFeed', base.head.probeFeed, isPos),
    probeDistance: pick(rawHead, 'probeDistance', base.head.probeDistance, isPos),
    pierceHeight: pick(rawHead, 'pierceHeight', base.head.pierceHeight, isFin),
    cutHeight: pick(rawHead, 'cutHeight', base.head.cutHeight, isFin),
    plungeFeed: pick(rawHead, 'plungeFeed', base.head.plungeFeed, isPos),
    clearance: pick(rawHead, 'clearance', base.head.clearance, isFin),
  };

  let sfRaw = raw.starfire;
  if (sfRaw !== undefined && !isPlainObject(sfRaw)) {
    repaired = true;
    sfRaw = {};
  } else {
    sfRaw = sfRaw ?? {};
  }
  const starfire = {
    model: pick(sfRaw, 'model', base.starfire.model, v => STARFIRE_MODEL_SET.has(v)),
    feedMode: pick(sfRaw, 'feedMode', base.starfire.feedMode, v => STARFIRE_FEED_SET.has(v)),
    dwellMode: pick(sfRaw, 'dwellMode', base.starfire.dwellMode, v => STARFIRE_DWELL_SET.has(v)),
    lineNumbers: pick(sfRaw, 'lineNumbers', base.starfire.lineNumbers, isBool),
    endCode: pick(sfRaw, 'endCode', base.starfire.endCode, v => STARFIRE_END_SET.has(v)),
    kerfCancel: pick(sfRaw, 'kerfCancel', base.starfire.kerfCancel, isBool),
    g17: pick(sfRaw, 'g17', base.starfire.g17, isBool),
  };

  // Migrate legacy torch*/thc* M-code keys if present and new laser*/height* keys are empty/absent.
  const pickCode = (key, legacyKey) => {
    const val = (raw[key] !== undefined && raw[key] !== '') ? raw[key] : (raw[legacyKey] !== undefined ? raw[legacyKey] : raw[key]);
    if (val === undefined) return '';
    if (isStr(val)) return val;
    repaired = true;
    return '';
  };

  const kinematics = pick(raw, 'kinematics', base.kinematics, v => KINEMATICS_SET.has(v));
  const emitZ = pick(raw, 'emitZ', base.emitZ, isBool);
  const rawBevelMode = pick(raw, 'bevelMode', base.bevelMode, v => BEVEL_MODE_SET.has(v));

  const machine = {
    controller,
    kinematics,
    emitZ,
    laserPowerKw: pick(raw, 'laserPowerKw', base.laserPowerKw, v => typeof v === 'number' && LASER_POWERS_KW.includes(v)),
    rotaryWord,
    rotaryUnits: pick(raw, 'rotaryUnits', base.rotaryUnits, v => v === 'deg' || v === 'mm'),
    rotaryReverse: pick(raw, 'rotaryReverse', base.rotaryReverse, isBool),
    units: pick(raw, 'units', base.units, v => v === 'mm' || v === 'in'),
    chuck: pick(raw, 'chuck', base.chuck, v => v === 'left' || v === 'right'),
    chuckKeepOut: pick(raw, 'chuckKeepOut', base.chuckKeepOut, isNonNeg),
    safeZ: pick(raw, 'safeZ', base.safeZ, v => v === null || isFin(v)),
    rotaryLimit: pick(raw, 'rotaryLimit', base.rotaryLimit, isNonNeg),
    unwindRotary: pick(raw, 'unwindRotary', base.unwindRotary, isBool),
    bevelMode: kinematics === '3-axis' ? 'vertical' : rawBevelMode,
    bevelLimit: pick(raw, 'bevelLimit', base.bevelLimit, v => isNonNeg(v) && v <= 60),
    headRadius: pick(raw, 'headRadius', base.headRadius, isNonNeg),
    emitPowerWord: pick(raw, 'emitPowerWord', base.emitPowerWord, isBool),
    dwellUnits: pick(raw, 'dwellUnits', base.dwellUnits, v => v === 's' || v === 'ms'),
    laserOn: pickCode('laserOn', 'torchOn'),
    laserOff: pickCode('laserOff', 'torchOff'),
    heightOn: pickCode('heightOn', 'thcOn'),
    heightOff: pickCode('heightOff', 'thcOff'),
    gasOn: pick(raw, 'gasOn', base.gasOn, isStr),
    gasOff: pick(raw, 'gasOff', base.gasOff, isStr),
    travelX: pick(raw, 'travelX', base.travelX, isPos),
    travelY: pick(raw, 'travelY', base.travelY, isPos),
    rapidX: pick(raw, 'rapidX', base.rapidX, isPos),
    rapidA: pick(raw, 'rapidA', base.rapidA, isPos),
    rapidB: pick(raw, 'rapidB', base.rapidB, isPos),
    rapidZ: pick(raw, 'rapidZ', base.rapidZ, isPos),
    leadIn: pick(raw, 'leadIn', base.leadIn, isNonNeg),
    overcut: pick(raw, 'overcut', base.overcut, isNonNeg),
    leadOut: pick(raw, 'leadOut', base.leadOut, isNonNeg),
    starfire,
    head,
  };

  return { machine, repaired };
}

export const sanitizeMachine = raw => sanitizeMachineWithStatus(raw).machine;

function sanitizeJobWithStatus(raw) {
  if (!isPlainObject(raw)) return null;
  const idOk = typeof raw.id === 'string' && raw.id.trim().length > 0;
  const nameOk = typeof raw.name === 'string' && raw.name.trim().length > 0;
  const proc = raw.process;
  const procOk = proc === undefined || isPlainObject(proc);
  if (idOk && nameOk && procOk) return { job: raw, repaired: false };
  const job = { ...raw };
  if (!idOk) job.id = newId();
  if (!nameOk) job.name = 'Untitled part';
  if (!procOk) job.process = {};
  return { job, repaired: true };
}

export function createStore() {
  const storedMachine = loadLocal('machine', null);
  let machine;
  let machineRepaired = false;
  if (storedMachine === null) {
    machine = defaultMachine();
  } else {
    ({ machine, repaired: machineRepaired } = sanitizeMachineWithStatus(storedMachine));
  }

  const saved = loadLocal('jobs', null);
  const rawTheme = loadLocal('theme', 'light');
  const { corruptKeys } = getStorageStatus();
  const machineCorrupt = corruptKeys.includes('machine');
  const jobsCorrupt = corruptKeys.includes('jobs');

  const validPairs = [];
  let jobsRepaired = false;
  if (saved !== null) {
    if (!Array.isArray(saved)) {
      jobsRepaired = true;
    } else {
      for (const rawJob of saved) {
        const sanitized = sanitizeJobWithStatus(rawJob);
        if (!sanitized) {
          jobsRepaired = true;
          continue;
        }
        try {
          validPairs.push({ job: sanitized.job, plan: planFor(sanitized.job, machine) });
          if (sanitized.repaired) jobsRepaired = true;
        } catch {
          jobsRepaired = true;
        }
      }
      if (saved.length === 0) jobsRepaired = true;
    }
  }

  let jobs;
  let job;
  let plan;
  if (validPairs.length) {
    jobs = validPairs.map(p => p.job);
    job = jobs[0];
    plan = validPairs[0].plan;
  } else {
    job = defaultJob();
    jobs = [job];
    try {
      plan = planFor(job, machine);
    } catch {
      machine = defaultMachine();
      job = defaultJob();
      jobs = [job];
      plan = planFor(job, machine);
      machineRepaired = true;
    }
  }

  const theme = rawTheme === 'dark' || rawTheme === 'light' ? rawTheme : 'light';

  let bootNotice = null;
  const hadMachineIssue = machineCorrupt || machineRepaired;
  const hadJobsIssue = jobsCorrupt || jobsRepaired;
  if (hadMachineIssue && hadJobsIssue) {
    bootNotice = 'Saved machine and part data could not be read and were restored to safe defaults.';
  } else if (hadMachineIssue) {
    bootNotice = 'Saved machine settings were updated or restored to Starfire 5-axis defaults.';
  } else if (hadJobsIssue) {
    bootNotice = validPairs.length
      ? 'Some saved parts could not be loaded or were repaired.'
      : 'Saved parts could not be read; starting with a default part.';
  }

  let state = {
    jobs,
    job,
    machine,
    plan,
    tab: 'tube',
    editing: null,
    adding: false,
    flat: false,
    sheet: 'half',
    dialog: null,
    proposal: null,
    proposed: [],
    talk: [],
    toast: null,
    bootNotice,
    refit: 0,
    theme,
  };
  let past = [];
  let future = [];
  let lastEdit = { key: null, at: 0 };
  const listeners = new Set();

  const set = patch => {
    state = { ...state, ...patch };
    for (const fn of listeners) fn(state);
  };

  const keep = next => {
    const list = state.jobs.map(j => (j.id === next.id ? next : j));
    saveLocal('jobs', list);
    return list;
  };

  const show = (next, extra = {}) => {
    const nextPlan = planFor(next, state.machine);
    set({
      job: next, jobs: keep(next), plan: nextPlan, proposal: null, proposed: [], toast: null, ...extra,
    });
  };

  const stillThere = (next, editing) => (
    editing === 'left' || editing === 'right' || next.openings.some(o => o.id === editing) ? editing : null);

  return {
    get: () => state,
    set,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,

    edit(change, key = null, extra) {
      const next = typeof change === 'function' ? change(state.job) : { ...state.job, ...change };
      const nextPlan = planFor(next, state.machine);
      const now = Date.now();
      const merge = key && key === lastEdit.key && now - lastEdit.at < MERGE_MS;
      if (!merge) past = [...past.slice(-HISTORY), state.job];
      lastEdit = { key, at: now };
      future = [];
      set({
        job: next, jobs: keep(next), plan: nextPlan, proposal: null, proposed: [], toast: null, ...extra,
      });
    },
    settle() {
      lastEdit = { key: null, at: 0 };
    },
    undo() {
      if (!past.length) return;
      lastEdit = { key: null, at: 0 };
      future = [state.job, ...future];
      const next = past[past.length - 1];
      past = past.slice(0, -1);
      show(next, { editing: stillThere(next, state.editing) });
    },
    redo() {
      if (!future.length) return;
      lastEdit = { key: null, at: 0 };
      past = [...past, state.job];
      const [next, ...rest] = future;
      future = rest;
      show(next, { editing: stillThere(next, state.editing) });
    },
    editTube(patch, key) {
      this.edit(j => ({ ...j, tube: fitTube({ ...j.tube, ...patch }) }), key ?? `tube.${Object.keys(patch)}`);
    },
    editEnd(side, patch) {
      this.edit(j => ({ ...j, [side]: { ...j[side], ...patch } }), `${side}.${Object.keys(patch)}`);
    },
    editOpening(id, patch, key) {
      this.edit(j => ({ ...j, openings: j.openings.map(o => (o.id === id ? { ...o, ...patch } : o)) }),
        `${id}.${key ?? Object.keys(patch)}`);
    },
    addOpening(type) {
      const opening = newOpening(type, Math.round(state.job.tube.length / 2));
      this.edit(j => ({ ...j, openings: [...j.openings, opening] }), null, { editing: opening.id, adding: false });
    },
    copyOpening(id) {
      const from = state.job.openings.find(o => o.id === id);
      const shift = (from.length ?? from.size) + 15;
      const x = from.x + shift < state.job.tube.length ? from.x + shift : Math.max(0, from.x - shift);
      const opening = { ...from, id: newId(), x };
      this.edit(j => ({ ...j, openings: [...j.openings, opening] }), null, { editing: opening.id });
    },
    removeOpening(id) {
      this.edit(j => ({ ...j, openings: j.openings.filter(o => o.id !== id) }), null, { editing: null });
      this.toast('Opening removed', { label: 'Undo', run: () => this.undo() });
    },
    editMachine(patch) {
      const next = sanitizeMachine({ ...state.machine, ...patch });
      const nextPlan = planFor(state.proposal ?? state.job, next);
      saveLocal('machine', next);
      set({ machine: next, plan: nextPlan });
    },
    editHead(patch) {
      this.editMachine({ head: { ...state.machine.head, ...patch } });
    },
    setTheme(theme) {
      const next = theme === 'dark' || theme === 'light' ? theme : 'light';
      saveLocal('theme', next);
      set({ theme: next });
    },

    go(tab) {
      this.dropPreview();
      set({ tab, adding: false });
    },
    openCut(source) {
      this.dropPreview();
      set({ tab: 'cuts', editing: source, adding: false });
    },

    preview(next, sources) {
      set({ proposal: next, plan: planFor(next, state.machine), proposed: sources });
    },
    dropPreview() {
      if (state.proposal) set({ proposal: null, plan: planFor(state.job, state.machine), proposed: [] });
    },
    takePreview() {
      if (state.proposal) this.edit(() => state.proposal);
    },

    openJob(id) {
      const next = state.jobs.find(j => j.id === id);
      if (!next) return;
      past = [];
      future = [];
      lastEdit = { key: null, at: 0 };
      const jobsNow = [next, ...state.jobs.filter(j => j.id !== id)];
      saveLocal('jobs', jobsNow);
      set({ job: next, jobs: jobsNow, plan: planFor(next, state.machine), editing: null, adding: false, proposal: null, proposed: [], talk: [], toast: null, dialog: null, refit: state.refit + 1 });
    },
    newJob() {
      const next = { ...blankJob(), id: newId() };
      state = { ...state, jobs: [next, ...state.jobs] };
      this.openJob(next.id);
      set({ tab: 'tube' });
    },
    copyJob() {
      const next = { ...state.job, id: newId(), name: `${state.job.name} copy` };
      state = { ...state, jobs: [next, ...state.jobs] };
      this.openJob(next.id);
    },
    loadSample(sample) {
      if (!sample || typeof sample.buildJob !== 'function') return;
      const rawPatch = sample.machinePatch ?? {};
      const nextSf = { ...state.machine.starfire, ...(rawPatch.starfire ?? {}) };
      const nextCtrl = rawPatch.controller ?? state.machine.controller;
      if (nextCtrl === 'fscut' && nextSf.dwellMode === 'internal') nextSf.dwellMode = 'G04P';
      const nextMachine = sanitizeMachine({ ...state.machine, ...rawPatch, starfire: nextSf });
      const next = sample.buildJob();
      const jobsNow = [next, ...state.jobs.filter(j => j.name !== next.name)];
      past = [];
      future = [];
      lastEdit = { key: null, at: 0 };
      saveLocal('machine', nextMachine);
      saveLocal('jobs', jobsNow);
      set({
        machine: nextMachine,
        job: next,
        jobs: jobsNow,
        plan: createPlan(next, nextMachine, mm => length(mm, nextMachine.units)),
        editing: null,
        adding: false,
        proposal: null,
        proposed: [],
        talk: [],
        toast: null,
        dialog: null,
        refit: state.refit + 1,
      });
      this.toast(`Loaded sample: ${next.name}. Verify with laser OFF.`);
    },
    removeJob(id) {
      const before = state.jobs;
      const beforeJob = state.job;
      if (!before.some(j => j.id === id)) return;
      const remaining = before.filter(j => j.id !== id);
      if (!remaining.length) {
        const fallback = defaultJob();
        const nextPlan = planFor(fallback, state.machine);
        past = [];
        future = [];
        saveLocal('jobs', [fallback]);
        set({
          jobs: [fallback], job: fallback, plan: nextPlan,
          editing: null, adding: false, proposal: null, proposed: [],
        });
        this.toast('Part deleted', {
          label: 'Undo',
          run: () => {
            saveLocal('jobs', before);
            set({ jobs: before, job: beforeJob, plan: planFor(beforeJob, state.machine) });
          },
        });
        return;
      }
      const nextJob = state.job.id === id ? remaining[0] : state.job;
      saveLocal('jobs', remaining);
      if (nextJob !== state.job) {
        past = [];
        future = [];
        set({
          jobs: remaining, job: nextJob, plan: planFor(nextJob, state.machine),
          editing: null, adding: false, proposal: null, proposed: [],
        });
      } else {
        set({ jobs: remaining });
      }
      this.toast('Part deleted', {
        label: 'Undo',
        run: () => {
          saveLocal('jobs', before);
          set({ jobs: before });
        },
      });
    },

    toast(text, action) {
      const toast = { text, action, id: Date.now() };
      set({ toast });
      setTimeout(() => {
        if (state.toast?.id === toast.id) set({ toast: null });
      }, action ? 6000 : 3200);
    },
  };
}
