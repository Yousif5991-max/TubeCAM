/** Geometry that lives on the tube surface and can be unrolled. */

import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { placeOnSurface } from '../engine/profile.mjs';

const spot = {};

/** A mesh from engine/mesh.mjs. World axes: X along, Y up, Z towards you. */
export class SurfaceMesh extends Mesh {
  constructor(material, inward = false) {
    super(new BufferGeometry(), material);
    this.inward = inward;
    this.data = null;
    this.frustumCulled = false;
  }

  setData(data) {
    this.geometry.dispose();
    const geometry = new BufferGeometry();
    const n = data.s.length;
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      uv[i * 2] = data.s[i];
      uv[i * 2 + 1] = data.x[i];
    }
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3));
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    geometry.setIndex(new BufferAttribute(data.index, 1));
    this.geometry = geometry;
    this.data = data;
  }

  place(table, middle) {
    if (!this.data) return;
    const { s, x, inner } = this.data;
    const position = this.geometry.attributes.position;
    const normal = this.geometry.attributes.normal;
    const side = this.inward ? -1 : 1;
    for (let i = 0; i < s.length; i++) {
      placeOnSurface(table, s[i], 0, inner[i] === 1, spot);
      position.array[i * 3] = x[i] - middle;
      position.array[i * 3 + 1] = spot.z;
      position.array[i * 3 + 2] = -spot.y;
      normal.array[i * 3 + 1] = spot.nz * side;
      normal.array[i * 3 + 2] = -spot.ny * side;
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
    this.geometry.computeBoundingSphere();
  }
}

/** Split a path into short pieces that never straddle the underside seam. */
export function toSegments(profile, points, step = 3) {
  const p = profile.perimeter;
  const half = p / 2;
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const parts = Math.max(1, Math.ceil(Math.abs(b.s - a.s) / step));
    for (let k = 0; k < parts; k++) {
      const at = t => ({ s: a.s + (b.s - a.s) * t, x: a.x + (b.x - a.x) * t });
      const u = at(k / parts);
      const v = at((k + 1) / parts);
      const shift = p * Math.floor(((u.s + v.s) / 2 + half) / p);
      const clip = value => Math.min(half, Math.max(-half, value - shift));
      out.push({ s0: clip(u.s), x0: u.x, s1: clip(v.s), x1: v.x, i, f: (k + 0.5) / parts });
    }
  }
  return out;
}

/** Constant-width lines drawn on the surface. */
export class SurfaceLines extends LineSegments2 {
  constructor({ width = 2, color = 0xffffff, lift = 0.25, vertexColors = false, opacity = 1 } = {}) {
    super(new LineSegmentsGeometry(), new LineMaterial({
      linewidth: width, color, vertexColors, transparent: opacity < 1, opacity,
    }));
    this.lift = lift;
    this.segments = [];
    this.capacity = 0;
    this.frustumCulled = false;
  }

  setSegments(segments) {
    this.segments = segments;
    this.visible = segments.length > 0;
    if (!segments.length) {
      this.geometry.instanceCount = 0;
      return;
    }
    if (segments.length <= this.capacity && this.geometry.attributes.instanceStart) {
      this.geometry.instanceCount = segments.length;
      return;
    }
    this.geometry.dispose();
    this.geometry = new LineSegmentsGeometry();
    this.capacity = segments.length;
    this.geometry.setPositions(new Float32Array(segments.length * 6));
    if (this.material.vertexColors) this.geometry.setColors(new Float32Array(segments.length * 6).fill(1));
    this.geometry.instanceCount = segments.length;
  }

  place(table, middle) {
    if (!this.segments.length) return;
    const buffer = this.geometry.attributes.instanceStart.data;
    this.segments.forEach((seg, i) => {
      placeOnSurface(table, seg.s0, this.lift, false, spot);
      buffer.array.set([seg.x0 - middle, spot.z, -spot.y], i * 6);
      placeOnSurface(table, seg.s1, this.lift, false, spot);
      buffer.array.set([seg.x1 - middle, spot.z, -spot.y], i * 6 + 3);
    });
    buffer.needsUpdate = true;
  }

  /** colour(segment, out) writes r, g, b into out. */
  paint(colour) {
    if (!this.segments.length) return;
    const buffer = this.geometry.attributes.instanceColorStart.data;
    const rgb = [0, 0, 0];
    this.segments.forEach((seg, i) => {
      colour(seg, rgb);
      buffer.array.set(rgb, i * 6);
      buffer.array.set(rgb, i * 6 + 3);
    });
    buffer.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
