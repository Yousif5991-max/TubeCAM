/**
 * Meshes the cut tube directly in the (s, x) flat pattern.
 *
 * The pattern is sliced into narrow strips at every outline point, so inside a
 * strip each cut edge is a straight line and the metal is a stack of
 * trapezoids. That gives exact edges for any mix of shapes without boolean
 * solids. Walls run along the torch direction, as the real cut does.
 */

const EPS = 1e-4;

const collector = () => ({ s: [], x: [], inner: [], index: [] });

function quad(out, pts, flip = false) {
  const base = out.s.length;
  for (const [s, x, inner] of pts) {
    out.s.push(s);
    out.x.push(x);
    out.inner.push(inner);
  }
  if (flip) out.index.push(base, base + 2, base + 1, base, base + 3, base + 2);
  else out.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

const finish = part => ({
  s: Float32Array.from(part.s),
  x: Float32Array.from(part.x),
  inner: Uint8Array.from(part.inner),
  index: Uint32Array.from(part.index),
});

/** Copies of a loop shifted by whole turns, where they show in the pattern. */
function visibleCopies(loop, perimeter) {
  const half = perimeter / 2;
  const min = Math.min(...loop.map(p => p.s));
  const max = Math.max(...loop.map(p => p.s));
  return [-perimeter, 0, perimeter]
    .filter(shift => max + shift > -half + EPS && min + shift < half - EPS)
    .map(shift => loop.map(p => ({ s: p.s + shift, x: p.x })));
}

function stationsFor(profile, loops) {
  const half = profile.perimeter / 2;
  const all = [...profile.stations()];
  for (const loop of loops) for (const p of loop) if (Math.abs(p.s) < half) all.push(p.s);
  all.sort((a, b) => a - b);
  return all.filter((s, i) => i === 0 || s - all[i - 1] > EPS);
}

function stationIndex(stations, s) {
  let lo = 0;
  let hi = stations.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (stations[mid] < s - EPS * 1.5) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** For every strip, the edges of each loop that cross it. */
function crossings(stations, loops) {
  const strips = Array.from({ length: stations.length - 1 }, () => []);
  const sides = [];
  loops.forEach((loop, id) => {
    loop.forEach((p, i) => {
      const q = loop[(i + 1) % loop.length];
      const [a, b] = p.s <= q.s ? [p, q] : [q, p];
      if (b.s - a.s <= EPS) {
        sides.push({ s: a.s, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x) });
        return;
      }
      const slope = (b.x - a.x) / (b.s - a.s);
      const from = stationIndex(stations, a.s);
      const to = stationIndex(stations, b.s);
      for (let k = from; k < to; k++) {
        strips[k].push({
          id,
          xa: a.x + slope * (Math.max(a.s, stations[k]) - a.s),
          xb: a.x + slope * (Math.min(b.s, stations[k + 1]) - a.s),
        });
      }
    });
  });
  return { strips, sides };
}

function gapsIn(strip) {
  const byLoop = new Map();
  for (const edge of strip) {
    if (!byLoop.has(edge.id)) byLoop.set(edge.id, []);
    byLoop.get(edge.id).push(edge);
  }
  const gaps = [];
  for (const edges of byLoop.values()) {
    edges.sort((p, q) => p.xa + p.xb - q.xa - q.xb);
    for (let i = 0; i + 1 < edges.length; i += 2) gaps.push([edges[i], edges[i + 1]]);
  }
  return gaps.sort((p, q) => p[0].xa + p[0].xb - q[0].xa - q[0].xb);
}

function emit(parts, sa, sb, lo, hi) {
  const { outer, inner, walls } = parts;
  const la = Math.min(lo.xa, hi.xa);
  const lb = Math.min(lo.xb, hi.xb);
  if (hi.xa - la < EPS && hi.xb - lb < EPS) return;
  quad(outer, [[sa, la, 0], [sa, hi.xa, 0], [sb, hi.xb, 0], [sb, lb, 0]]);
  quad(inner, [[sa, la, 1], [sa, hi.xa, 1], [sb, hi.xb, 1], [sb, lb, 1]], true);
  quad(walls, [[sa, la, 0], [sb, lb, 0], [sb, lb, 1], [sa, la, 1]]);
  quad(walls, [[sa, hi.xa, 0], [sb, hi.xb, 0], [sb, hi.xb, 1], [sa, hi.xa, 1]], true);
}

const newParts = () => ({ outer: collector(), inner: collector(), walls: collector() });

const pack = parts => ({
  outer: finish(parts.outer),
  inner: finish(parts.inner),
  walls: finish(parts.walls),
});

/** Tube between two end curves, minus the openings. Curves are x = f(s). */
export function buildTubeMesh(profile, left, right, openings = []) {
  const loops = openings.flatMap(loop => visibleCopies(loop, profile.perimeter));
  const stations = stationsFor(profile, loops);
  const { strips, sides } = crossings(stations, loops);
  const parts = newParts();

  strips.forEach((strip, k) => {
    const sa = stations[k];
    const sb = stations[k + 1];
    const start = { xa: left(sa), xb: left(sb) };
    const stop = { xa: right(sa), xb: right(sb) };
    let lo = start;
    for (const [from, to] of gapsIn(strip)) {
      const mid = e => e.xa + e.xb;
      if (mid(to) <= mid(lo)) continue;
      if (mid(from) >= mid(stop)) break;
      if (mid(from) > mid(lo)) emit(parts, sa, sb, lo, from);
      lo = { xa: Math.max(lo.xa, to.xa), xb: Math.max(lo.xb, to.xb) };
    }
    if (lo.xa + lo.xb < stop.xa + stop.xb) emit(parts, sa, sb, lo, stop);
  });

  for (const { s, x0, x1 } of sides) {
    const lo = Math.max(x0, left(s));
    const hi = Math.min(x1, right(s));
    if (hi > lo && Math.abs(s) <= profile.perimeter / 2) {
      quad(parts.walls, [[s, lo, 0], [s, hi, 0], [s, hi, 1], [s, lo, 1]]);
    }
  }
  return pack(parts);
}

/** The piece of metal that drops out of an opening. */
export function buildSlugMesh(profile, loop) {
  const loops = visibleCopies(loop, profile.perimeter);
  const stations = stationsFor(profile, loops);
  const parts = newParts();
  crossings(stations, loops).strips.forEach((strip, k) => {
    for (const [from, to] of gapsIn(strip)) emit(parts, stations[k], stations[k + 1], from, to);
  });
  return pack(parts);
}
