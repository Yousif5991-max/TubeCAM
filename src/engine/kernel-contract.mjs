/**
 * Pluggable CAD geometry kernel adapter registry.
 *
 * Keeps TubeCAM focused and lightweight on Android/Web (`occt-wasm` today),
 * while defining the exact capability contract for future desktop native OCCT
 * or commercially licensed Parasolid/ACIS + SolidWorks `.sldprt` translators.
 */

export const KERNEL_REGISTRY = {
  'occt-wasm': {
    id: 'occt-wasm',
    name: 'OpenCascade WASM (occt-import-js)',
    license: 'LGPL-2.1',
    tier: 'active-mobile-web',
    approxSizeMb: 7.5,
    capabilities: {
      step: true,
      iges: true,
      brep: true,
      sldprt: false,
      sldasm: false,
      booleanOps: false,
      exactHoles: false,
      filletChamfer: false,
    },
  },
  'occt-native': {
    id: 'occt-native',
    name: 'OpenCascade Full Native (Desktop)',
    license: 'LGPL-2.1',
    tier: 'planned-desktop',
    approxSizeMb: 120,
    capabilities: {
      step: true,
      iges: true,
      brep: true,
      sldprt: false,
      sldasm: false,
      booleanOps: true,
      exactHoles: true,
      filletChamfer: true,
    },
  },
  parasolid: {
    id: 'parasolid',
    name: 'Parasolid / Native CAD Translator',
    license: 'commercial',
    tier: 'planned-enterprise',
    approxSizeMb: 280,
    capabilities: {
      step: true,
      iges: true,
      brep: true,
      sldprt: true,
      sldasm: true,
      booleanOps: true,
      exactHoles: true,
      filletChamfer: true,
    },
  },
};

/** Selects the best registered kernel matching required capabilities (or falls back to occt-wasm). */
export function resolveKernelSpec(required = []) {
  const entries = Object.values(KERNEL_REGISTRY);
  for (const spec of entries) {
    if (required.every(cap => spec.capabilities[cap] === true)) return spec;
  }
  return KERNEL_REGISTRY['occt-wasm'];
}
