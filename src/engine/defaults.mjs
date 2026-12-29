/** Starting job and machine for a 5-axis fiber-laser tube cutter with Starfire CNC. */

export const STARFIRE_MODELS = ['SF-2100C', 'SF-2100S', 'SF-2200S', 'SF-2300S'];
export const STARFIRE_FEED_MODES = ['G94', 'G93'];
export const STARFIRE_DWELL_MODES = ['G04P', 'G04X', 'internal'];
export const STARFIRE_END_CODES = ['M30', 'M02'];
export const STARFIRE_SENSING_MODES = ['internal', 'capacitive', 'switch'];
export const BEVEL_MODES = ['vertical', 'normal'];
export const MACHINE_KINEMATICS = ['5-axis', '3-axis'];

export const CONTROLLERS = {
  starfire: {
    name: 'Starfire (SF-2100 / 5-Axis Laser)',
    extension: 'cnc',
    rotary: 'A',
    allowedRotaries: ['A', 'C'],
    probe: 'G38.2',
    on: 'M07',
    off: 'M08',
    dwell: true,
    setup: [],
  },
  fscut: {
    name: 'FSCUT / CypCut (TubesT .nc)',
    extension: 'nc',
    rotary: 'A',
    allowedRotaries: ['A', 'C'],
    probe: 'G38.2',
    on: 'M03',
    off: 'M05',
    dwell: true,
    setup: [],
  },
};

let serial = 0;
export const newId = () => `c${Date.now().toString(36)}${(serial++).toString(36)}`;

export const COMMON_SIZES = {
  round: [21.3, 26.9, 33.7, 42.4, 48.3, 60.3, 76.1, 88.9, 114.3].map(od => ({ od })),
  square: [20, 25, 30, 40, 50, 60, 80, 100].map(width => ({ width })),
  rect: [[40, 20], [50, 25], [50, 30], [60, 30], [60, 40], [80, 40], [100, 50], [120, 60]].map(([width, height]) => ({ width, height })),
};

/**
 * One-tap shop-floor presets matched to common 6 m tube-laser setups in Egypt
 * (10th of Ramadan, 6th of October, Sadat City, Alexandria job shops).
 * Always verify OEM M-codes and +B/-B sign with a laser-OFF dry run.
 */
export const EGYPT_MACHINE_PRESETS = [
  {
    id: 'egypt-light-2kw',
    label: 'EG Light 2 kW (6 m)',
    note: 'Furniture, gates & thin tubes (1-3 mm)',
    patch: {
      laserPowerKw: 2,
      bevelMode: 'vertical',
      travelX: 6000,
      chuckKeepOut: 120,
      starfire: { model: 'SF-2100C', feedMode: 'G94', dwellMode: 'G04P', endCode: 'M30', kerfCancel: true, g17: true },
    },
  },
  {
    id: 'egypt-jobshop-3kw',
    label: 'EG Job Shop 3 kW (6 m)',
    note: 'General fabrication & miter bevel (1.5-6 mm)',
    patch: {
      laserPowerKw: 3,
      bevelMode: 'normal',
      bevelLimit: 45,
      travelX: 6000,
      chuckKeepOut: 150,
      starfire: { model: 'SF-2200S', feedMode: 'G94', dwellMode: 'G04P', endCode: 'M30', kerfCancel: true, g17: true },
    },
  },
  {
    id: 'egypt-heavy-6kw',
    label: 'EG Heavy 6 kW (6 m)',
    note: 'Structural SHS/RHS & thick pipe (4-12 mm)',
    patch: {
      laserPowerKw: 6,
      bevelMode: 'normal',
      bevelLimit: 45,
      travelX: 6000,
      chuckKeepOut: 200,
      starfire: { model: 'SF-2300S', feedMode: 'G94', dwellMode: 'G04P', endCode: 'M30', kerfCancel: true, g17: true },
    },
  },
  {
    id: 'egypt-fscut-3kw',
    label: 'EG FSCUT/TubesT 3 kW',
    note: 'CypCut / FSCUT .nc + JSON cut-layer manifest (6 m)',
    patch: {
      controller: 'fscut',
      kinematics: '5-axis',
      laserPowerKw: 3,
      bevelMode: 'normal',
      bevelLimit: 45,
      travelX: 6000,
      chuckKeepOut: 150,
      laserOn: '',
      laserOff: '',
    },
  },
  {
    id: 'egypt-3axis-xy-chuck',
    label: 'EG 3-Axis X/Y + Chuck',
    note: 'X/Y nozzle motion + rotary chuck A only (no B bevel axis)',
    patch: {
      kinematics: '3-axis',
      emitZ: true,
      laserPowerKw: 2,
      bevelMode: 'vertical',
      travelX: 6000,
      travelY: 150,
      chuckKeepOut: 120,
      starfire: { model: 'SF-2100C', feedMode: 'G94', dwellMode: 'G04P', endCode: 'M30', kerfCancel: true, g17: true },
    },
  },
];

export const newEnd = (type = 'straight') => ({ type, angle: type === 'saddle' ? 90 : 45, turn: 0, mate: 60.3, offset: 0, fit: 'outside' });

const OPENING_SHAPES = {
  hole: { size: 16 },
  slot: { length: 40, width: 14, turn: 0 },
  rect: { length: 40, width: 25, corner: 3, turn: 0 },
  polygon: { size: 24, sides: 6, turn: 0 },
  branch: { size: 33.7, angle: 60 },
};

export function newOpening(type, x) {
  return {
    id: newId(), type, x, at: 0, face: 'top', offset: 0,
    count: 1, pitch: 50, around: 1, wrap: false, ...OPENING_SHAPES[type],
  };
}

export function defaultJob() {
  return {
    id: newId(),
    name: 'Handrail brace',
    tube: { shape: 'round', od: 60.3, width: 60, height: 40, corner: 6, wall: 3.2, length: 340, material: 'mild' },
    left: { ...newEnd('miter'), angle: 45 },
    right: { ...newEnd('saddle'), mate: 76.1, fit: 'inside' },
    openings: [
      { ...newOpening('slot', 150), length: 46, width: 14 },
      { ...newOpening('hole', 205), size: 14, count: 3, pitch: 32 },
    ],
    process: {},
  };
}

export function blankJob() {
  const job = defaultJob();
  return { ...job, name: 'New part', left: newEnd(), right: newEnd(), openings: [] };
}

/**
 * Built-in verified shop-floor sample jobs (matching samples/01..03).
 * Tapping one loads both the parametric tube/cuts and its matching machine preset.
 */
export const SAMPLE_JOBS = [
  {
    id: 'handrail-bevel',
    label: '01 Handrail Bevel (Starfire 3 kW)',
    note: 'Ø60.3 × 3.2 mm · 800 mm · 45° bevel miter + 3 holes + slot',
    machinePatch: {
      controller: 'starfire',
      laserPowerKw: 3,
      bevelMode: 'normal',
      bevelLimit: 45,
      travelX: 6000,
      chuckKeepOut: 150,
      laserOn: '',
      laserOff: '',
      starfire: { model: 'SF-2200S', feedMode: 'G94', dwellMode: 'G04P', endCode: 'M30', kerfCancel: true, g17: true },
    },
    buildJob: () => ({
      id: newId(),
      name: 'Handrail 5-Axis Bevel',
      tube: { shape: 'round', od: 60.3, width: 60, height: 40, corner: 6, wall: 3.2, length: 800, material: 'mild' },
      left: newEnd('none'),
      right: { ...newEnd('miter'), angle: 45 },
      openings: [
        { ...newOpening('slot', 420), length: 40, width: 14 },
        { ...newOpening('hole', 540), size: 14, count: 3, pitch: 35 },
      ],
      process: {},
    }),
  },
  {
    id: 'egypt-gate-post',
    label: '02 EG Gate Post (FSCUT 3 kW)',
    note: '50 × 25 × 2 mm · 1200 mm · lock rect + 2 hinge holes (.nc)',
    machinePatch: {
      controller: 'fscut',
      laserPowerKw: 3,
      bevelMode: 'vertical',
      bevelLimit: 45,
      travelX: 6000,
      chuckKeepOut: 150,
      laserOn: '',
      laserOff: '',
      starfire: { model: 'SF-2100C', feedMode: 'G94', dwellMode: 'G04P', endCode: 'M30', kerfCancel: true, g17: true },
    },
    buildJob: () => ({
      id: newId(),
      name: 'Egypt Gate Post 50x25',
      tube: { shape: 'rect', od: 60.3, width: 50, height: 25, corner: 4, wall: 2.0, length: 1200, material: 'mild' },
      left: newEnd('none'),
      right: newEnd('straight'),
      openings: [
        { ...newOpening('hole', 380), size: 12, count: 2, pitch: 80 },
        { ...newOpening('rect', 760), length: 45, width: 20, corner: 3 },
      ],
      process: {},
    }),
  },
  {
    id: 'stainless-rack',
    label: '03 SS304 Frame (Starfire 2 kW N2)',
    note: '40 × 40 × 1.5 mm · 600 mm · stainless 4-hole rail',
    machinePatch: {
      controller: 'starfire',
      laserPowerKw: 2,
      bevelMode: 'vertical',
      bevelLimit: 45,
      travelX: 6000,
      chuckKeepOut: 120,
      laserOn: '',
      laserOff: '',
      starfire: { model: 'SF-2100C', feedMode: 'G94', dwellMode: 'G04P', endCode: 'M30', kerfCancel: true, g17: true },
    },
    buildJob: () => ({
      id: newId(),
      name: 'Stainless 304 Frame 40x40',
      tube: { shape: 'square', od: 60.3, width: 40, height: 40, corner: 3, wall: 1.5, length: 600, material: 'stainless' },
      left: newEnd('none'),
      right: newEnd('straight'),
      openings: [
        { ...newOpening('hole', 260), size: 12, count: 4, pitch: 55 },
      ],
      process: {},
    }),
  },
];

/**
 * Default machine profile: 5-axis Fiber Laser tube cutter
 * (X/Y/Z linear head + B bevel axis [B0 vertical] + A fixed rotary chuck)
 * controlled by Starfire SF-2100/2200/2300 series CNC.
 */
export function defaultMachine() {
  return {
    controller: 'starfire',
    kinematics: '5-axis',
    emitZ: true,
    laserPowerKw: 2,
    rotaryWord: 'A',
    rotaryUnits: 'deg',
    rotaryReverse: false,
    units: 'mm',
    chuck: 'left',
    chuckKeepOut: 0,
    safeZ: null,
    rotaryLimit: 0,
    unwindRotary: false,
    bevelMode: 'vertical',
    bevelLimit: 45,
    headRadius: 20,
    emitPowerWord: false,
    dwellUnits: 's',
    laserOn: '',
    laserOff: '',
    heightOn: '',
    heightOff: '',
    gasOn: '',
    gasOff: '',
    travelX: 3000,
    travelY: 150,
    rapidX: 10000,
    rapidA: 7200,
    rapidB: 3600,
    rapidZ: 5000,
    leadIn: 2,
    overcut: 1.5,
    leadOut: 0,
    starfire: {
      model: 'SF-2100C',
      feedMode: 'G94',
      dwellMode: 'G04P',
      lineNumbers: false,
      endCode: 'M30',
      kerfCancel: true,
      g17: true,
    },
    head: {
      touchOff: false,
      sensingMode: 'internal',
      followHeight: true,
      switchTravel: 0.5,
      probeFeed: 600,
      probeDistance: 60,
      pierceHeight: 4.0,
      cutHeight: 1.0,
      plungeFeed: 1500,
      clearance: 20,
    },
  };
}
