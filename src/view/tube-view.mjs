/** The 3D viewport: finished part, toolpaths, simulation and flat pattern. */

/* global document, requestAnimationFrame, cancelAnimationFrame */

import {
  BufferAttribute, BufferGeometry, BoxGeometry, CanvasTexture, CylinderGeometry, DirectionalLight, Group,
  MOUSE, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry,
  Points, PointsMaterial, Raycaster, Scene, TOUCH, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { surfaceTable, placeOnSurface, wrapS } from '../engine/profile.mjs';
import { buildTubeMesh, buildSlugMesh } from '../engine/mesh.mjs';
import { sampleSteps } from '../engine/program.mjs';
import { samplePlayback } from '../engine/playback.mjs';
import { applyFinish, cutMaterial, innerMaterial, MAX_DYE, outerMaterial, studioLight } from './steel.mjs';
import { SurfaceLines, SurfaceMesh, toSegments } from './surface.mjs';
import { createTorch } from './torch.mjs';
import { TWIN_SLOT_MAP, createTwinMeshObject, parseStlBuffer } from './twin-loader.mjs';

const RAD = Math.PI / 180;
const STOCK = 16;
const heading = (turn, tilt) => new Vector3(
  Math.sin(turn * RAD) * Math.cos(tilt * RAD), Math.sin(tilt * RAD), Math.cos(turn * RAD) * Math.cos(tilt * RAD));
const FROM_ABOVE = new Vector3(0, 1, 0.0005).normalize();
const INK = 0x1a2420;
const ARC = 0xf0561d;

const ease = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const calm = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function discTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new CanvasTexture(canvas);
  ctx.beginPath();
  ctx.arc(32, 32, 28, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  return new CanvasTexture(canvas);
}

function shadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new CanvasTexture(canvas);
  ctx.scale(1, 0.25);
  const g = ctx.createRadialGradient(128, 128, 20, 128, 128, 126);
  g.addColorStop(0, 'rgba(12,20,16,0.55)');
  g.addColorStop(0.6, 'rgba(12,20,16,0.2)');
  g.addColorStop(1, 'rgba(12,20,16,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new CanvasTexture(canvas);
}

/** Colour of the kerf behind the arc: white hot, then the tints steel cools through. */
const HEAT = [[0, 1, 0.97, 0.88], [5, 1, 0.72, 0.28], [16, 0.92, 0.33, 0.08], [30, 0.44, 0.16, 0.36], [48, 0.12, 0.2, 0.5], [75, 0.04, 0.05, 0.05]];
function heat(distance, out) {
  for (let i = 1; i < HEAT.length; i++) {
    if (distance <= HEAT[i][0]) {
      const a = HEAT[i - 1];
      const b = HEAT[i];
      const t = (distance - a[0]) / (b[0] - a[0]);
      for (let k = 0; k < 3; k++) out[k] = a[k + 1] + (b[k + 1] - a[k + 1]) * t;
      return;
    }
  }
  const last = HEAT[HEAT.length - 1];
  out[0] = last[1];
  out[1] = last[2];
  out[2] = last[3];
}

export class TubeView {
  constructor(canvas, { onPick, onDrag, onFrame, onContextLost, onContextRestored } = {}) {
    this.canvas = canvas;
    this.handlers = { onPick, onDrag, onFrame, onContextLost, onContextRestored };
    this.disposed = false;
    this.contextLost = false;
    this.queued = 0;
    for (const slot of [...(this.twinMeshes?.keys?.() ?? [])]) this.clearTwinMesh(slot);
    this.simLines = [];
    this.falling = [];

    try {
      this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
      this.renderer.toneMapping = NeutralToneMapping;
      this.renderer.toneMappingExposure = 1.02;
      this.renderer.setClearColor(0, 0);

      this.scene = new Scene();
      this.scene.environment = null;
      this.envFrame = 0;
      this.envTimer = 0;
      const sun = new DirectionalLight(0xffffff, 0.9);
      sun.position.set(80, 260, 200);
      this.scene.add(sun);
      this.camera = new PerspectiveCamera(26, 1, 1, 20000);

      const { material, uniforms } = outerMaterial();
      this.materials = { outer: material, inner: innerMaterial(), cut: cutMaterial() };
      this.uniforms = uniforms;

      this.rotor = new Group();
      this.scene.add(this.rotor);
      this.part = this.#tubeGroup();
      this.remnant = this.#tubeGroup();
      this.pick = new SurfaceMesh(new MeshBasicMaterial());
      this.pick.visible = false;
      this.edges = new SurfaceLines({ color: INK, width: 1.5, lift: 0.12 });
      this.chosen = new SurfaceLines({ color: 0xffffff, width: 3, lift: 0.3 });
      this.paths = new SurfaceLines({ color: ARC, width: 2.4, lift: 0.4 });
      this.pierces = new Points(new BufferGeometry(), new PointsMaterial({
        color: ARC, size: 7, sizeAttenuation: false, map: discTexture(), alphaTest: 0.5, transparent: true,
      }));
      this.pierces.frustumCulled = false;
      this.rotor.add(this.part.group, this.remnant.group, this.pick, this.edges, this.chosen, this.paths, this.pierces);

      this.torch = createTorch();
      this.torch.visible = false;
      this.scene.add(this.torch);
      this.chuck = this.#buildChuck();
      this.rotor.add(this.chuck);
      this.keepOutRing = new Mesh(
        new CylinderGeometry(1, 1, 1, 48, 1, true),
        new MeshBasicMaterial({ color: 0xd93829, transparent: true, opacity: 0.16, depthWrite: false, side: 2 }),
      );
      this.keepOutRing.rotation.z = Math.PI / 2;
      this.keepOutRing.visible = false;
      this.scene.add(this.keepOutRing);
      this.rapidLines = new SurfaceLines({ color: 0x3b82f6, width: 1.4, lift: 6, opacity: 0.55 });
      this.rapidLines.visible = false;
      this.rotor.add(this.rapidLines);
      this.playback = null;
      this.cameraPreset = 'overview';
      this.twinMeshes = new Map();
      this.mate = new Mesh(new CylinderGeometry(1, 1, 1, 72, 1, true), new MeshStandardMaterial({
        color: 0x5f7069, metalness: 0.1, roughness: 0.8, transparent: true, opacity: 0.2, depthWrite: false,
      }));
      this.mate.visible = false;
      this.scene.add(this.mate);
      this.shadow = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
      this.shadow.rotation.x = -Math.PI / 2;
      this.scene.add(this.shadow);

      this.look = { mode: 'part', marked: [], editing: null, flat: false };
      this.unroll = 0;
      this.time = 0;
      this.done = null;
      this.tween = null;

      // Registered before the orbit controls so a drag on a cut can claim the touch.
      this.pointer = null;
      this.raycaster = new Raycaster();
      canvas.addEventListener('pointerdown', this.#down);
      canvas.addEventListener('pointermove', this.#move);
      canvas.addEventListener('pointerup', this.#up);
      canvas.addEventListener('pointercancel', this.#up);
      canvas.addEventListener('webglcontextlost', this.#contextLost);
      canvas.addEventListener('webglcontextrestored', this.#contextRestored);
      this.controls = new OrbitControls(this.camera, canvas);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.12;
      this.controls.zoomSpeed = 0.9;
      this.controls.addEventListener('change', this.#invalidate);
      this.controls.addEventListener('start', () => { this.tween = null; });
      // Defer PMREM cubemap generation until browser is idle after first paint.
      const scheduleEnv = () => {
        if (this.disposed || this.contextLost) return;
        const run = () => {
          this.envTimer = 0;
          if (this.disposed || this.contextLost) return;
          try {
            this.scene.environment = studioLight(this.renderer);
            this.#invalidate();
          } catch {
            // Keep direct lighting fallback if PMREM shader compilation fails on-device.
          }
        };
        if (typeof globalThis.requestIdleCallback === 'function') {
          this.envTimer = globalThis.requestIdleCallback(run, { timeout: 2000 });
          this.envIsIdle = true;
        } else {
          this.envTimer = setTimeout(run, 180);
          this.envIsIdle = false;
        }
      };
      this.envFrame = requestAnimationFrame(() => {
        this.envFrame = 0;
        scheduleEnv();
      });
    } catch (err) {
      this.dispose();
      throw err;
    }
  }

  #tubeGroup() {
    const group = new Group();
    const outer = new SurfaceMesh(this.materials.outer);
    const inner = new SurfaceMesh(this.materials.inner, true);
    const walls = new SurfaceMesh(this.materials.cut);
    group.add(outer, inner, walls);
    return { group, outer, inner, walls };
  }

  #fill(target, mesh) {
    target.outer.setData(mesh.outer);
    target.inner.setData(mesh.inner);
    target.walls.setData(mesh.walls);
    this.#placeGroup(target);
  }

  #placeGroup(target) {
    for (const key of ['outer', 'inner', 'walls']) target[key].place(this.table, this.middle);
  }

  #buildChuck() {
    const group = new Group();
    const body = new MeshStandardMaterial({ color: 0x6d7a74, metalness: 0.55, roughness: 0.55 });
    const steel = new MeshStandardMaterial({ color: 0x9aa3a2, metalness: 0.85, roughness: 0.38 });
    const disc = new Mesh(new CylinderGeometry(1, 1, 1, 72), body);
    disc.rotation.z = Math.PI / 2;
    group.add(disc);
    const jaws = [0, 1, 2].map(i => {
      const arm = new Group();
      const jaw = new Mesh(new BoxGeometry(1, 1, 1), steel);
      arm.add(jaw);
      arm.rotation.x = (i * 2 * Math.PI) / 3 + 0.3;
      group.add(arm);
      return jaw;
    });
    group.visible = false;
    group.userData = { disc, jaws };
    return group;
  }

  setPlan(plan, { refit = false } = {}) {
    if (this.disposed) return;
    const first = !this.plan;
    const resized = first || plan.profile.perimeter !== this.plan.profile.perimeter
      || plan.job.tube.length !== this.plan.job.tube.length;
    this.plan = plan;
    this.middle = plan.job.tube.length / 2;
    this.table = surfaceTable(plan.profile, this.unroll);
    this.uniforms.uPerimeter.value = plan.profile.perimeter;
    applyFinish(plan.job.tube.material, this.materials.outer, this.uniforms, this.materials.inner);

    const openings = plan.cuts.filter(c => c.kind === 'opening' && !c.error);
    if (openings.length === 0) {
      this.finished = buildTubeMesh(plan.profile, plan.ends.left.at, plan.ends.right.at);
      this.pick.setData(this.finished.outer);
    } else {
      this.pick.setData(buildTubeMesh(plan.profile, plan.ends.left.at, plan.ends.right.at).outer);
      this.finished = buildTubeMesh(plan.profile, plan.ends.left.at, plan.ends.right.at, openings.map(c => c.contour));
    }
    this.pick.place(this.table, this.middle);

    const good = plan.cuts.filter(c => !c.error);
    this.paths.setSegments(good.flatMap(c => toSegments(plan.profile, c.path)));
    this.pierces.userData.points = good.map(c => ({ s: wrapS(plan.profile, c.path[0].s), x: c.path[0].x }));
    this.pierces.geometry.dispose();
    this.pierces.geometry = new BufferGeometry();
    this.pierces.geometry.setAttribute('position', new BufferAttribute(new Float32Array(good.length * 3), 3));
    this.simulated = null;

    const height = plan.profile.maxRadius;
    this.shadow.position.y = -height - 16;
    this.shadow.scale.set(plan.job.tube.length * 1.25, height * 6, 1);
    const { disc, jaws } = this.chuck.userData;
    const side = plan.machine.chuck === 'right' ? 1 : -1;
    const grip = side * (this.middle + STOCK + 40);
    disc.scale.set(height * 2, 24, height * 2);
    disc.position.x = grip + side * 27;
    for (const jaw of jaws) {
      jaw.scale.set(32, height * 0.8, height * 0.55);
      jaw.position.set(grip, height * 1.4, 0);
    }
    const keepOut = plan.machine.chuckKeepOut ?? 0;
    this.keepOutRing.userData.visible = keepOut > 0;
    if (keepOut > 0) {
      const rRing = height * 1.18;
      this.keepOutRing.scale.set(rRing, keepOut, rRing);
      this.keepOutRing.position.x = side * (this.middle - keepOut / 2);
    }

    this.setLook(this.look, true);
    if (refit || resized) this.fit(!first);
    this.#invalidate();
  }

  /** marked: cuts to dye. editing: the one opening that can be dragged. */
  setLook(look, force = false) {
    const was = this.look;
    this.look = { ...was, ...look };
    if (!this.plan) return;
    const { mode, flat } = this.look;
    if (force || mode !== was.mode) {
      this.done = null;
      if (mode === 'sim' && this.simulated !== this.plan) this.#prepareSimulation();
      if (mode === 'sim') this.setTime(this.time, true);
      else {
        this.#fill(this.part, this.finished);
        this.part.group.position.x = 0;
        this.rotor.rotation.x = 0;
      }
      const sim = mode === 'sim';
      this.torch.visible = sim;
      this.chuck.visible = sim && this.unroll < 0.01;
      this.keepOutRing.visible = sim && this.unroll < 0.01 && Boolean(this.keepOutRing.userData.visible);
      this.rapidLines.visible = sim && this.rapidLines.segments.length > 0;
      this.remnant.group.visible = sim && this.remnant.group.visible;
      for (const line of this.simLines) line.visible = sim && line.visible;
      this.paths.visible = mode === 'paths' && this.paths.segments.length > 0;
      this.pierces.visible = mode === 'paths';
    }
    this.#outline();
    this.#dye();
    this.#showMate();
    if (flat !== was.flat || (mode === 'sim') !== (was.mode === 'sim')) this.fit(true);
    this.#replaceSurfaces();
    this.#invalidate();
  }

  #outline() {
    const { cuts, profile } = this.plan;
    const { mode, marked } = this.look;
    const loops = keep => (mode === 'sim' ? [] : cuts.filter(c => !c.error && keep(c)).flatMap(c =>
      toSegments(profile, c.kind === 'end' ? c.contour : [...c.contour, c.contour[0]])));
    this.edges.setSegments(loops(c => !marked.includes(c.source)));
    this.chosen.setSegments(loops(c => marked.includes(c.source)));
  }

  /** Brushes dye round each marked cut, or one patch per source when there are many copies. */
  #dye() {
    const { cuts, profile, ends, job } = this.plan;
    const own = this.look.mode === 'sim' ? [] : cuts.filter(c => !c.error && this.look.marked.includes(c.source));
    const groups = own.length <= MAX_DYE ? own.map(c => [c]) : this.look.marked.map(source => own.filter(c => c.source === source));
    const patches = groups.filter(g => g.length).slice(0, MAX_DYE);
    patches.forEach((group, i) => {
      const [first] = group;
      let x0 = Infinity;
      let x1 = -Infinity;
      let half = profile.perimeter;
      let mid = 0;
      if (first.kind === 'end') {
        const reach = Math.max(14, Math.min(24, job.tube.length * 0.07));
        if (first.source === 'left') [x0, x1] = [-5, ends.left.depth.max + reach];
        else [x0, x1] = [job.tube.length - ends.right.depth.max - reach, job.tube.length + 5];
      } else {
        mid = first.centre.s;
        half = 0;
        for (const p of group.flatMap(c => c.contour)) {
          x0 = Math.min(x0, p.x - 8);
          x1 = Math.max(x1, p.x + 8);
          half = Math.max(half, Math.abs(wrapS(profile, p.s - mid)) + 8);
        }
      }
      this.uniforms.uDyeBoxes.value[i].set(mid, (x0 + x1) / 2, half, (x1 - x0) / 2);
    });
    this.uniforms.uDyeCount.value = patches.length;
  }

  /** Ghost of the tube a saddle sits on. */
  #showMate() {
    const [selected] = this.look.marked.length === 1 ? this.look.marked : [];
    const end = selected === 'left' || selected === 'right' ? this.plan.job[selected] : null;
    const depth = end && this.plan.ends[selected].depth;
    const show = end?.type === 'saddle' && depth.max > 0 && this.look.mode === 'part' && this.unroll < 0.01;
    this.mate.visible = Boolean(show);
    if (!show) return;
    const { length } = this.plan.job.tube;
    const side = selected === 'left' ? 1 : -1;
    const turn = end.turn * RAD;
    const lean = end.angle * RAD;
    const along = { y: Math.sin(turn), z: Math.cos(turn) };
    const across = { y: Math.cos(turn), z: -Math.sin(turn) };
    const x = selected === 'left' ? -depth.shift : length + depth.shift;
    this.mate.position.set(x - this.middle, across.z * end.offset, -across.y * end.offset);
    const axis = new Vector3(side * Math.cos(lean), along.z * Math.sin(lean), -along.y * Math.sin(lean));
    this.mate.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize());
    const r = end.mate / 2;
    this.mate.scale.set(r, Math.max(this.plan.profile.maxRadius, r) * 4.2, r);
  }

  #prepareSimulation() {
    this.simulated = this.plan;
    const good = this.plan.cuts.filter(c => !c.error);
    for (const line of this.simLines) {
      this.rotor.remove(line);
      line.dispose();
    }
    this.#clearFalling();
    const { steps, cuts, profile, process } = this.plan;
    for (const slot of [...(this.twinMeshes?.keys?.() ?? [])]) this.clearTwinMesh(slot);
    this.simLines = [];
    for (const cut of good) {
      const op = cuts.indexOf(cut);
      const own = steps.filter(s => s.type === 'cut' && s.op === op);
      if (!own.length || !cut.positions?.length) continue;
      const points = cut.positions.map(p => ({ s: profile.sAt(p.a * RAD), x: p.x }));
      const line = new SurfaceLines({ width: 2.4, lift: 0.35, vertexColors: true });
      const segs = toSegments(profile, points)
        .filter(seg => seg.i > 0 && seg.i <= own.length)
        .map(seg => ({
          ...seg, time: own[seg.i - 1].t0 + (own[seg.i - 1].t1 - own[seg.i - 1].t0) * seg.f,
        }));
      line.setSegments(segs);
      line.userData = { cut, op, start: own[0].t0, end: own[own.length - 1].t1, rate: process.feed / 60 };
      line.visible = false;
      this.rotor.add(line);
      this.simLines.push(line);
    }
  }

  /** Metal left standing at a point in the program. */
  #simulatedMesh(doneOps) {
    const { cuts, profile, ends, job, machine } = this.plan;
    const isDone = source => cuts.some((c, op) => c.source === source && doneOps.has(op));
    const chuckSide = machine.chuck === 'right' ? 'right' : 'left';
    const { length } = job.tube;
    const spare = side => {
      if (side === chuckSide) return STOCK + 60;
      return job[side].type === 'none' ? 0 : STOCK;
    };
    const left = isDone('left') ? ends.left.at : () => -spare('left');
    const right = isDone('right') ? ends.right.at : () => length + spare('right');
    const holes = cuts.filter((c, op) => c.kind === 'opening' && doneOps.has(op)).map(c => c.contour);
    this.#fill(this.part, buildTubeMesh(profile, left, right, holes));

    const parted = isDone(chuckSide);
    this.remnant.group.visible = parted;
    this.part.group.position.x = parted ? (chuckSide === 'left' ? 5 : -5) : 0;
    if (parted) {
      const far = spare(chuckSide);
      this.#fill(this.remnant, chuckSide === 'left'
        ? buildTubeMesh(profile, () => -far, ends.left.at)
        : buildTubeMesh(profile, ends.right.at, () => length + far));
    }
  }

  setPlayback(playback) {
    this.playback = playback;
    if (!this.plan || !playback?.rapidSegments?.length) {
      this.rapidLines?.setSegments?.([]);
      if (this.rapidLines) this.rapidLines.visible = false;
      return;
    }
    this.rapidLines.setSegments(playback.rapidSegments.map(s => ({
      s0: wrapS(this.plan.profile, s.s0), x0: s.x0, s1: wrapS(this.plan.profile, s.s1), x1: s.x1, i: 0, f: 0.5,
    })));
    this.rapidLines.place(this.table, this.middle);
    this.rapidLines.visible = this.look.mode === 'sim';
    this.#invalidate();
  }

  setCameraPreset(preset) {
    this.cameraPreset = preset || 'overview';
    if (!this.plan || !this.width) return;
    const { job, profile, machine } = this.plan;
    if (this.cameraPreset === 'overview') {
      this.fit(true);
      return;
    }
    if (this.cameraPreset === 'end') {
      this.#go({ dir: new Vector3(1, 0.25, 0.12).normalize(), target: new Vector3(job.tube.length * 0.4, 0, 0), distance: profile.maxRadius * 8.5, unroll: 0 });
      return;
    }
    if (this.cameraPreset === 'chuck') {
      const side = machine.chuck === 'right' ? 1 : -1;
      this.#go({
        dir: new Vector3(-side * 0.45, 0.42, 0.78).normalize(),
        target: new Vector3(side * (this.middle * 0.85), 0, 0),
        distance: profile.maxRadius * 7.5 + (machine.chuckKeepOut ?? 0) * 1.4,
        unroll: 0,
      });
      return;
    }
    this.setTime(this.time, true);
  }

  setTime(time, jump = false) {
    this.time = time;
    if (this.look.mode !== 'sim' || !this.plan) return;
    const { steps, profile, cuts } = this.plan;
    const at = this.playback?.frames?.length
      ? samplePlayback(this.playback, time)
      : sampleSteps(steps, time);
    if (!at) {
      this.#simulatedMesh(new Set());
      return;
    }

    const doneOps = new Set(this.simLines.filter(l => time >= l.userData.end).map(l => l.userData.op));
    const key = [...doneOps].join();
    if (key !== this.done) {
      const before = this.done ? this.done.split(',').map(Number) : [];
      if (!jump && this.done !== null && doneOps.size === before.length + 1) {
        const newest = [...doneOps].find(op => !before.includes(op));
        if (newest !== undefined) this.#drop(cuts[newest]);
      }
      this.done = key;
      this.#simulatedMesh(doneOps);
    }

    for (const line of this.simLines) {
      const { op, rate, end, start } = line.userData;
      line.visible = !doneOps.has(op);
      if (!line.visible) continue;
      const running = time > start && time < end;
      if (running || !line.userData.fresh || line.userData.wasRunning) {
        line.paint((seg, rgb) => {
          if (seg.time > time) rgb.splice(0, 3, 0.78, 0.83, 0.8);
          else heat((time - seg.time) * rate, rgb);
        });
        line.userData.fresh = true;
        line.userData.wasRunning = running;
      }
    }

    const phi = at.a * RAD;
    const s = wrapS(profile, profile.sAt(phi));
    const under = profile.polar(s).r;
    const rolled = 1 - this.unroll;
    this.rotor.rotation.x = phi * rolled;
    const spot = placeOnSurface(this.table, s);
    this.torch.position.set(
      at.x - this.middle,
      under * rolled + spot.z * this.unroll,
      -(spot.y + (at.y ?? 0)) * this.unroll - (at.y ?? 0) * rolled,
    );
    const flicker = 0.75 + 0.25 * Math.sin(time * 190) * Math.sin(time * 73);
    const hasCollision = Boolean(at.collision);
    this.torch.setState({ h: at.level + at.h - under, laser: at.laser ?? at.torch, b: at.b ?? 0, flicker, collision: hasCollision });
    if (this.keepOutRing) this.keepOutRing.material.opacity = hasCollision ? 0.42 : 0.16;
    if ((this.cameraPreset === 'follow' || this.cameraPreset === 'macro') && !this.tween) {
      const targetX = at.x - this.middle;
      const targetY = under * rolled + spot.z * this.unroll;
      this.controls.target.set(targetX, targetY, 0);
      const dist = this.cameraPreset === 'macro' ? profile.maxRadius * 2.8 : profile.maxRadius * 6.5;
      this.camera.position.set(targetX + dist * 0.42, targetY + dist * 0.48, dist * 0.85);
      this.camera.lookAt(this.controls.target);
    }
    this.#invalidate();
  }

  /** The offcut falls away once its outline is closed. */
  #drop(cut) {
    if (this.unroll > 0.01 || calm()) return;
    const { profile, ends, job, machine } = this.plan;
    const chuckSide = machine.chuck === 'right' ? 'right' : 'left';
    if (cut.source === chuckSide) return;
    let mesh;
    if (cut.kind === 'opening') mesh = buildSlugMesh(profile, cut.contour);
    else if (cut.source === 'right') mesh = buildTubeMesh(profile, ends.right.at, () => job.tube.length + STOCK);
    else mesh = buildTubeMesh(profile, () => -STOCK, ends.left.at);
    const piece = this.#tubeGroup();
    this.#fill(piece, mesh);
    const holder = new Group();
    piece.group.rotation.x = this.rotor.rotation.x;
    holder.add(piece.group);
    this.scene.add(holder);
    this.falling.push({ holder, piece, born: performance.now(), out: cut.kind === 'end' ? (cut.source === 'right' ? 1 : -1) : 0 });
  }

  #clearFalling() {
    for (const { holder, piece } of this.falling ?? []) {
      this.scene?.remove?.(holder);
      for (const key of ['outer', 'inner', 'walls']) piece?.[key]?.geometry?.dispose?.();
    }
    this.falling = [];
  }

  #advanceFalling(now) {
    if (!this.falling.length) return;
    const limit = this.plan.profile.maxRadius * 5 + 60;
    for (const f of this.falling) {
      const t = (now - f.born) / 1000;
      f.holder.position.y = -900 * t * t;
      f.holder.position.x = f.out * 60 * t;
    }
    const over = this.falling.filter(f => f.holder.position.y < -limit);
    if (over.length) {
      const rest = this.falling.filter(f => !over.includes(f));
      this.falling = over;
      this.#clearFalling();
      this.falling = rest;
    }
    this.#invalidate();
  }

  #replaceSurfaces() {
    const { table, middle } = this;
    this.pick.place(table, middle);
    this.#placeGroup(this.part);
    if (this.remnant.group.visible) this.#placeGroup(this.remnant);
    for (const line of [this.edges, this.chosen, this.paths, ...this.simLines]) line.place(table, middle);
    const spots = this.pierces.userData.points ?? [];
    const position = this.pierces.geometry.attributes.position;
    if (position && spots.length) {
      const p = {};
      spots.forEach(({ s, x }, i) => {
        if (i >= position.count) return;
        placeOnSurface(table, s, 0.5, false, p);
        position.setXYZ(i, x - middle, p.z, -p.y);
      });
      position.needsUpdate = true;
    }
    this.shadow.material.opacity = 1 - this.unroll;
    this.shadow.visible = this.unroll < 0.98;
  }

  /** World position of a point given in tube axes. */
  world(x, y, z, out = new Vector3()) {
    return out.set(x - this.middle, z, -y);
  }

  onSurface(s, x, lift = 0, out = new Vector3()) {
    const p = placeOnSurface(this.table, wrapS(this.plan.profile, s), lift);
    return out.set(x - this.middle, p.z, -p.y);
  }

  /** Outline of the mating tube as lines of points, or null when it is not shown. */
  mateOutline() {
    if (!this.mate.visible) return null;
    const at = (angle, y) => this.mate.localToWorld(new Vector3(Math.cos(angle), y, Math.sin(angle)));
    const eye = this.mate.worldToLocal(this.camera.position.clone());
    const reach = Math.hypot(eye.x, eye.z);
    const rings = [0.5, -0.5].map(y => Array.from({ length: 49 }, (_, i) => at((i / 24) * Math.PI, y)));
    if (reach <= 1) return rings;
    // Its sides are where the surface turns away from the camera.
    const towards = Math.atan2(eye.z, eye.x);
    const open = Math.acos(1 / reach);
    return [...rings, ...[towards + open, towards - open].map(angle => [at(angle, 0.5), at(angle, -0.5)])];
  }

  /** Screen position in CSS pixels. */
  project(point) {
    const v = point.clone().project(this.camera);
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height };
  }

  /** True when the outside of the tube at (s, x) faces the camera. */
  faces(s, x) {
    const p = placeOnSurface(this.table, wrapS(this.plan.profile, s));
    const eye = this.camera.position;
    return (eye.x - (x - this.middle)) * 0 + (eye.y - p.z) * p.nz + (eye.z + p.y) * -p.ny > 0;
  }

  #bounds() {
    const { profile, job, machine } = this.plan;
    const l = job.tube.length;
    const r = profile.maxRadius;
    const sim = this.look.mode === 'sim';
    // Stock sticks out past the part, most of all on the chuck side.
    const chuckLeft = machine.chuck !== 'right';
    const x = sim ? [-l / 2 - (chuckLeft ? 92 : 22), l / 2 + (chuckLeft ? 22 : 92)] : [-l / 2, l / 2];
    if (this.look.flat) {
      const half = profile.perimeter / 2;
      return { x, y: [0, 0], z: [-half, half] };
    }
    return { x, y: [-r, sim ? r + 58 : r], z: [-r, r] };
  }

  /** Distance at which a box just fits the clear part of the screen. */
  #distanceFor(box, target, dir) {
    const right = new Vector3(0, 1, 0).cross(dir).normalize();
    const up = dir.clone().cross(right);
    const half = Math.tan((this.camera.fov * RAD) / 2);
    const clear = Math.max(0.35, 1 - ((this.inset?.top ?? 0) + (this.inset?.bottom ?? 0)) / this.height);
    const tanV = half * clear * 0.94;
    // The flat pattern needs a margin for its ruler.
    const tanH = ((half * this.width) / this.height) * (this.look.flat && this.look.mode !== 'sim' ? 0.8 : 0.88);
    const c = new Vector3();
    let distance = 1;
    for (const x of box.x) for (const y of box.y) for (const z of box.z) {
      c.set(x, y, z).sub(target);
      const depth = c.dot(dir);
      distance = Math.max(distance, Math.abs(c.dot(right)) / tanH + depth, Math.abs(c.dot(up)) / tanV + depth);
    }
    return distance;
  }

  #homeView() {
    const box = this.#bounds();
    const mid = ([a, b]) => (a + b) / 2;
    const target = new Vector3(mid(box.x), mid(box.y), mid(box.z));
    if (this.look.flat) {
      return { dir: FROM_ABOVE.clone(), target, distance: this.#distanceFor(box, target, FROM_ABOVE), unroll: 1 };
    }
    // Turn the tube until it fills the screen best, whatever its shape.
    let best = null;
    for (let turn = 26; turn <= 58; turn += 4) {
      const dir = heading(turn, 36);
      const distance = this.#distanceFor(box, target, dir);
      if (!best || distance < best.distance) best = { dir, target, distance, unroll: 0 };
    }
    return best;
  }

  /** Bring one cut round to face the user. */
  focus(source) {
    if (!this.plan || !this.width || this.look.flat || this.look.mode === 'sim') return;
    const home = this.#homeView();
    const { profile, job, ends, cuts } = this.plan;
    const own = cuts.filter(c => c.source === source && !c.error);
    const to = { ...home };
    if (source === 'left' || source === 'right') {
      const side = source === 'left' ? -1 : 1;
      const depth = ends[source].depth.max;
      // A saddle needs room for the tube it sits on.
      const mate = job[source].type === 'saddle' ? job[source].mate : 0;
      const x = side * (job.tube.length / 2 - depth / 2 - (mate ? 0 : profile.maxRadius * 0.7));
      const long = (job[source].turn ?? 0) % 360;
      to.dir = heading(side * 42, Math.cos(long * RAD) < -0.5 ? -8 : 30);
      to.target = new Vector3(x, 0, 0);
      const near = (profile.maxRadius * 3.4 + depth + mate * 1.5) / (job.tube.length || 1);
      to.distance = home.distance * Math.min(1, Math.max(0.3, near * 1.15));
    } else if (own.length) {
      const xs = own.map(c => c.centre.x);
      const phi = profile.polar(own[0].centre.s).phi;
      const span = Math.max(...xs) - Math.min(...xs) + profile.maxRadius * 4;
      // Look from a little to one side of the opening so its depth shows.
      const lean = phi - 0.75;
      to.dir = new Vector3(0.38, Math.cos(lean), -Math.sin(lean)).normalize();
      to.target = new Vector3((Math.max(...xs) + Math.min(...xs)) / 2 - this.middle, 0, 0);
      to.distance = home.distance * Math.min(1, Math.max(0.38, (span / job.tube.length) * 1.15));
    }
    this.#go(to);
  }

  fit(animated = true) {
    if (!this.plan || !this.width) return;
    const to = this.#homeView();
    this.controls.enableRotate = !this.look.flat;
    this.controls.touches.ONE = this.look.flat ? TOUCH.PAN : TOUCH.ROTATE;
    this.controls.mouseButtons.LEFT = this.look.flat ? MOUSE.PAN : MOUSE.ROTATE;
    this.controls.minDistance = to.distance * 0.12;
    this.controls.maxDistance = to.distance * 3;
    this.#go(to, animated);
  }

  #go(to, animated = true) {
    if (!animated || calm()) {
      this.tween = null;
      this.#pose(to, to, 1);
    } else {
      const offset = this.camera.position.clone().sub(this.controls.target);
      const from = { dir: offset.clone().normalize(), target: this.controls.target.clone(), distance: offset.length(), unroll: this.unroll };
      this.tween = { from, to, start: performance.now(), length: from.unroll === to.unroll ? 520 : 900 };
    }
    this.#invalidate();
  }

  #pose(from, to, t) {
    const dir = from.dir.clone().lerp(to.dir, t).normalize();
    const target = from.target.clone().lerp(to.target, t);
    const distance = from.distance + (to.distance - from.distance) * t;
    this.controls.target.copy(target);
    this.camera.position.copy(target).addScaledVector(dir, distance);
    this.camera.lookAt(target);
    const unroll = from.unroll + (to.unroll - from.unroll) * t;
    if (unroll !== this.unroll) {
      this.unroll = unroll;
      this.table = surfaceTable(this.plan.profile, unroll);
      this.chuck.visible = this.look.mode === 'sim' && unroll < 0.01;
      this.#showMate();
      this.#replaceSurfaces();
      if (this.look.mode === 'sim') this.setTime(this.time, true);
    }
  }

  resize(inset = this.inset) {
    if (this.disposed) return;
    const { clientWidth, clientHeight } = this.canvas.parentElement;
    if (!clientWidth || !clientHeight) return;
    const first = !this.width;
    // Measured with the old size and the old inset, or the part creeps nearer each time.
    const before = first || !this.plan ? 0 : this.#homeView().distance;
    this.inset = inset;
    this.width = clientWidth;
    this.height = clientHeight;
    this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    const drop = ((inset?.bottom ?? 0) - (inset?.top ?? 0)) / 2;
    this.camera.setViewOffset(clientWidth, clientHeight, 0, drop, clientWidth, clientHeight);
    this.camera.updateProjectionMatrix();
    if (first) this.fit(false);
    else if (before) this.#rescale(this.#homeView().distance / before);
    this.#render();
  }

  /** Same view, nearer or further, so the part keeps its place as the stage changes size. */
  #rescale(ratio) {
    if (this.tween) this.tween.to = { ...this.tween.to, distance: this.tween.to.distance * ratio };
    const { target } = this.controls;
    this.controls.minDistance *= ratio;
    this.controls.maxDistance *= ratio;
    this.camera.position.sub(target).multiplyScalar(ratio).add(target);
  }

  #hit(event) {
    const box = this.canvas.getBoundingClientRect();
    const at = new Vector2(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      1 - ((event.clientY - box.top) / box.height) * 2,
    );
    this.raycaster.setFromCamera(at, this.camera);
    const hit = this.raycaster.intersectObject(this.pick, false)[0];
    return hit ? { s: hit.uv.x, x: hit.uv.y } : null;
  }

  /** The cut nearest to a point on the tube, if one is close enough to mean it. */
  #cutAt({ s, x }) {
    const { cuts, profile, ends } = this.plan;
    const reach = this.camera.position.distanceTo(this.controls.target) * 0.022;
    let best = null;
    cuts.forEach(cut => {
      if (cut.error) return;
      let gap;
      if (cut.kind === 'end') gap = Math.abs(x - ends[cut.source].at(s));
      else {
        const inside = cut.contour.map(p => ({ s: wrapS(profile, p.s - cut.centre.s), x: p.x }));
        const ds = Math.abs(wrapS(profile, s - cut.centre.s));
        const hs = Math.max(...inside.map(p => Math.abs(p.s)));
        const x0 = Math.min(...inside.map(p => p.x));
        const x1 = Math.max(...inside.map(p => p.x));
        gap = Math.max(ds - hs, x0 - x, x - x1, 0);
      }
      if (gap < reach && (!best || gap < best.gap)) best = { cut, gap };
    });
    return best?.cut ?? null;
  }

  #down = event => {
    if (!this.plan || (event.pointerType === 'mouse' && event.button !== 0)) return;
    this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, drag: null };
    if (this.look.mode !== 'part' || !this.look.editing) return;
    const hit = this.#hit(event);
    const cut = hit && this.#cutAt(hit);
    if (!cut || cut.kind !== 'opening' || cut.source !== this.look.editing) return;
    this.pointer.drag = { hit, source: cut.source };
    this.canvas.setPointerCapture(event.pointerId);
    this.controls.enabled = false;
    this.handlers.onDrag?.({ phase: 'start', source: cut.source });
    event.stopImmediatePropagation();
  };

  #move = event => {
    const { pointer } = this;
    if (!pointer || event.pointerId !== pointer.id) return;
    if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 7) pointer.moved = true;
    if (!pointer.drag || !pointer.moved) return;
    const hit = this.#hit(event);
    if (hit) {
      this.handlers.onDrag?.({
        phase: 'move', source: pointer.drag.source,
        dx: hit.x - pointer.drag.hit.x, ds: wrapS(this.plan.profile, hit.s - pointer.drag.hit.s),
      });
    }
  };

  #up = event => {
    const { pointer } = this;
    if (!pointer || event.pointerId !== pointer.id) return;
    this.pointer = null;
    if (pointer.drag) {
      this.controls.enabled = true;
      this.handlers.onDrag?.({ phase: 'end', source: pointer.drag.source });
      return;
    }
    if (pointer.moved || event.type === 'pointercancel') return;
    const hit = this.#hit(event);
    this.handlers.onPick?.(hit ? this.#cutAt(hit)?.source ?? null : null);
  };

  #contextLost = event => {
    event?.preventDefault?.();
    this.contextLost = true;
    if (this.queued) {
      cancelAnimationFrame(this.queued);
      this.queued = 0;
    }
    if (this.envFrame) {
      cancelAnimationFrame(this.envFrame);
      this.envFrame = 0;
    }
    if (this.envTimer) {
      if (this.envIsIdle && typeof globalThis.cancelIdleCallback === 'function') globalThis.cancelIdleCallback(this.envTimer);
      else clearTimeout(this.envTimer);
      this.envTimer = 0;
    }
    this.handlers.onContextLost?.();
  };

  #contextRestored = () => {
    if (this.disposed) return;
    this.contextLost = false;
    this.scene?.environment?.dispose?.();
    if (this.scene && this.renderer) {
      this.scene.environment = studioLight(this.renderer);
    }
    for (const mat of Object.values(this.materials ?? {})) {
      if (mat) mat.needsUpdate = true;
    }
    if (this.pierces?.material?.map) this.pierces.material.map.needsUpdate = true;
    if (this.shadow?.material?.map) this.shadow.material.map.needsUpdate = true;
    this.torch?.traverse?.(obj => {
      if (obj.material?.map) obj.material.map.needsUpdate = true;
    });
    const p = this.plan;
    this.plan = null;
    if (p) this.setPlan(p);
    this.handlers.onContextRestored?.();
    this.#invalidate();
  };

  #invalidate = () => {
    if (this.disposed || this.contextLost) return;
    if (!this.queued) this.queued = requestAnimationFrame(this.#tick);
  };

  #tick = now => {
    this.queued = 0;
    if (this.disposed || this.contextLost || !this.width || !this.plan) return;
    if (this.tween) {
      const t = Math.min(1, (now - this.tween.start) / this.tween.length);
      this.#pose(this.tween.from, this.tween.to, ease(Math.max(0, t)));
      if (t >= 1) this.tween = null;
      this.#invalidate();
    } else {
      this.controls.update();
    }
    this.#advanceFalling(now);
    this.#render();
  };

  #render() {
    if (this.disposed || this.contextLost || !this.width || !this.plan) return;
    this.renderer.render(this.scene, this.camera);
    this.handlers.onFrame?.(this);
  }

  /** Mounts an already-parsed STL object (avoids double-parsing and raw ArrayBuffer retention). */
  setTwinGeometry(slot, parsed, name = slot) {
    const spec = TWIN_SLOT_MAP[slot];
    if (!spec) throw new Error(`Unknown digital-twin slot: ${slot}`);
    if (!parsed?.geometry) throw new Error('Invalid parsed STL geometry.');
    this.clearTwinMesh(slot);
    const mesh = createTwinMeshObject(slot, parsed, name);
    const parent = spec.rotates ? this.rotor : this.scene;
    parent.add(mesh);
    this.twinMeshes.set(slot, { mesh, parent, meta: { slot, name, triangles: parsed.triangles, min: parsed.min, max: parsed.max, size: parsed.size } });
    if (slot === 'frontChuck' && this.chuck) this.chuck.visible = false;
    this.#invalidate();
    return this.twinMeshes.get(slot).meta;
  }

  /** Loads a real `.stl` CAD mesh from raw bytes into a machine digital-twin slot. */
  setTwinMesh(slot, arrayBuffer, name = slot) {
    const parsed = parseStlBuffer(arrayBuffer);
    return this.setTwinGeometry(slot, parsed, name);
  }

  /** Removes and disposes any loaded STL mesh from a machine digital-twin slot. */
  clearTwinMesh(slot) {
    const entry = this.twinMeshes.get(slot);
    if (!entry) return;
    entry.parent.remove(entry.mesh);
    entry.mesh.geometry?.dispose?.();
    entry.mesh.material?.dispose?.();
    this.twinMeshes.delete(slot);
    if (slot === 'frontChuck' && this.chuck) this.chuck.visible = true;
    this.#invalidate();
  }

  /** Summary metadata for all currently loaded digital-twin STL meshes. */
  getTwinMeshSummary() {
    return Object.fromEntries([...this.twinMeshes.entries()].map(([slot, entry]) => [slot, entry.meta]));
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.queued) {
      cancelAnimationFrame(this.queued);
      this.queued = 0;
    }
    if (this.envFrame) {
      cancelAnimationFrame(this.envFrame);
      this.envFrame = 0;
    }
    if (this.envTimer) {
      if (this.envIsIdle && typeof globalThis.cancelIdleCallback === 'function') globalThis.cancelIdleCallback(this.envTimer);
      else clearTimeout(this.envTimer);
      this.envTimer = 0;
    }
    this.canvas?.removeEventListener?.('pointerdown', this.#down);
    this.canvas?.removeEventListener?.('pointermove', this.#move);
    this.canvas?.removeEventListener?.('pointerup', this.#up);
    this.canvas?.removeEventListener?.('pointercancel', this.#up);
    this.canvas?.removeEventListener?.('webglcontextlost', this.#contextLost);
    this.canvas?.removeEventListener?.('webglcontextrestored', this.#contextRestored);
    this.controls?.dispose?.();
    if (this.scene?.environment) {
      this.scene.environment.dispose?.();
      this.scene.environment = null;
    }
    for (const mat of Object.values(this.materials ?? {})) mat?.dispose?.();
    for (const group of [this.part, this.remnant]) {
      for (const key of ['outer', 'inner', 'walls']) group?.[key]?.geometry?.dispose?.();
    }
    this.pick?.geometry?.dispose?.();
    this.pick?.material?.dispose?.();
    this.edges?.dispose?.();
    this.chosen?.dispose?.();
    this.paths?.dispose?.();
    this.pierces?.geometry?.dispose?.();
    this.pierces?.material?.map?.dispose?.();
    this.pierces?.material?.dispose?.();
    this.torch?.traverse?.(obj => {
      obj.geometry?.dispose?.();
      obj.material?.map?.dispose?.();
      obj.material?.dispose?.();
    });
    this.chuck?.traverse?.(obj => {
      obj.geometry?.dispose?.();
      obj.material?.dispose?.();
    });
    this.mate?.geometry?.dispose?.();
    this.mate?.material?.dispose?.();
    this.shadow?.geometry?.dispose?.();
    this.shadow?.material?.map?.dispose?.();
    this.shadow?.material?.dispose?.();
    for (const line of this.simLines ?? []) {
      this.rotor?.remove?.(line);
      line?.dispose?.();
    }
    for (const slot of [...(this.twinMeshes?.keys?.() ?? [])]) this.clearTwinMesh(slot);
    this.simLines = [];
    this.#clearFalling();
    this.renderer?.dispose?.();
  }
}
