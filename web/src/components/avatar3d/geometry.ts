import * as THREE from "three";

/**
 * Procedural building blocks for the hunter: lofted rings (torso, limbs,
 * head), tapered tubes (hair locks, trim) and decals that hug a lofted
 * surface (eyes, brows). Everything is low-poly and indexed so normals
 * stay smooth across seams.
 */

/** One cross-section of a loft: a superellipse at height `y`. */
export interface Ring {
  y: number;
  /** Half-width along x. */
  w: number;
  /** Depth towards +z (front). */
  df: number;
  /** Depth towards −z (back); defaults to `df`. */
  db?: number;
  cx?: number;
  cz?: number;
  /** Superellipse exponent: 2 = ellipse, higher = boxier. */
  n?: number;
}

const KEYS = ["w", "df", "db", "cx", "cz", "n"] as const;

function cr(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t2 * t);
}

function val(r: Ring, k: (typeof KEYS)[number]): number {
  if (k === "db") return r.db ?? r.df;
  if (k === "n") return r.n ?? 2;
  return r[k] ?? 0;
}

/** Catmull-Rom between `rings[i]` and `rings[i + 1]`; y stays linear so it is monotonic. */
export function lerpRing(rings: Ring[], i: number, t: number): Ring {
  const a = rings[Math.max(0, i - 1)];
  const b = rings[i];
  const c = rings[Math.min(rings.length - 1, i + 1)];
  const d = rings[Math.min(rings.length - 1, i + 2)];
  const out: Ring = { y: b.y + (c.y - b.y) * t, w: 0, df: 0 };
  for (const k of KEYS) out[k] = cr(val(a, k), val(b, k), val(c, k), val(d, k), t);
  out.w = Math.max(0.0005, out.w);
  out.df = Math.max(0.0005, out.df);
  out.db = Math.max(0.0005, out.db ?? 0);
  out.n = Math.max(1.2, out.n ?? 2);
  return out;
}

export function ringAtY(rings: Ring[], y: number): Ring {
  if (y <= rings[0].y) return lerpRing(rings, 0, 0);
  for (let i = 0; i < rings.length - 1; i++) {
    if (y <= rings[i + 1].y) return lerpRing(rings, i, (y - rings[i].y) / (rings[i + 1].y - rings[i].y));
  }
  return lerpRing(rings, rings.length - 2, 1);
}

/** Smoothly resampled rings: `steps` per key segment. */
export function resample(rings: Ring[], steps: number): Ring[] {
  const out: Ring[] = [];
  for (let i = 0; i < rings.length - 1; i++) for (let s = 0; s < steps; s++) out.push(lerpRing(rings, i, s / steps));
  out.push(lerpRing(rings, rings.length - 2, 1));
  return out;
}

/** Evenly spaced rings between two heights. */
export function slice(rings: Ring[], y0: number, y1: number, count: number): Ring[] {
  return Array.from({ length: count + 1 }, (_, i) => ringAtY(rings, y0 + ((y1 - y0) * i) / count));
}

/** θ = 0 faces +z (front), θ = π/2 faces +x. */
export function ringPoint(r: Ring, theta: number, offset = 0, out = new THREE.Vector3()): THREE.Vector3 {
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const e = 2 / (r.n ?? 2);
  const sx = Math.sign(s) * Math.pow(Math.abs(s), e);
  const sz = Math.sign(c) * Math.pow(Math.abs(c), e);
  const x = r.w * sx;
  const z = (c >= 0 ? r.df : (r.db ?? r.df)) * sz;
  if (offset) {
    const len = Math.hypot(x, z) || 1;
    return out.set((r.cx ?? 0) + x + (x / len) * offset, r.y, (r.cz ?? 0) + z + (z / len) * offset);
  }
  return out.set((r.cx ?? 0) + x, r.y, (r.cz ?? 0) + z);
}

/**
 * Indexed grid surface. `fn(i, j)` gives the vertex for column i (around)
 * and row j (along). With `closed`, column `cols` wraps to 0 so the seam
 * shares vertices. Caps add a pole at the centre of the first/last row.
 */
export function gridGeometry(
  cols: number,
  rows: number,
  fn: (i: number, j: number, out: THREE.Vector3) => THREE.Vector3,
  opts: { closed?: boolean; capStart?: boolean; capEnd?: boolean; flip?: boolean } = {},
): THREE.BufferGeometry {
  const { closed = true, capStart = false, capEnd = false, flip = false } = opts;
  const perRow = closed ? cols : cols + 1;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i < perRow; i++) {
      fn(i, j, v);
      pos.push(v.x, v.y, v.z);
      uv.push(i / cols, j / rows);
    }
  }
  const at = (i: number, j: number) => j * perRow + (closed ? i % cols : i);
  const tri = (a: number, b: number, c: number) => (flip ? idx.push(a, c, b) : idx.push(a, b, c));
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = at(i, j);
      const b = at(i + 1, j);
      const c = at(i, j + 1);
      const d = at(i + 1, j + 1);
      tri(a, b, c);
      tri(b, d, c);
    }
  }
  const pole = (j: number, top: boolean) => {
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i < perRow; i++) {
      const k = at(i, j) * 3;
      x += pos[k];
      y += pos[k + 1];
      z += pos[k + 2];
    }
    const p = pos.length / 3;
    pos.push(x / perRow, y / perRow, z / perRow);
    uv.push(0.5, top ? 1 : 0);
    for (let i = 0; i < cols; i++) {
      if (top) tri(p, at(i, j), at(i + 1, j));
      else tri(p, at(i + 1, j), at(i, j));
    }
  };
  if (capStart) pole(0, false);
  if (capEnd) pole(rows, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface LoftOpts {
  radial?: number;
  /** Arc [θ0, θ1]; omitted = closed ring. */
  arc?: [number, number];
  capStart?: boolean;
  capEnd?: boolean;
  /** Outward push per ring/angle, e.g. clothing over skin. */
  offset?: number | ((t: number, theta: number) => number);
  flip?: boolean;
}

/** Loft through already-sampled rings (ascending y). */
export function loft(rings: Ring[], opts: LoftOpts = {}): THREE.BufferGeometry {
  const { radial = 20, arc, capStart = !arc, capEnd = !arc, offset = 0, flip } = opts;
  const rows = rings.length - 1;
  return gridGeometry(
    radial,
    rows,
    (i, j, out) => {
      const theta = arc ? arc[0] + ((arc[1] - arc[0]) * i) / radial : (i / radial) * Math.PI * 2;
      const off = typeof offset === "number" ? offset : offset(j / rows, theta);
      return ringPoint(rings[j], theta, off, out);
    },
    { closed: !arc, capStart, capEnd, flip },
  );
}

/**
 * A tube along a smooth curve. `radius(t)` shapes it (taper to 0 for hair
 * tips); `flat` squashes the cross-section along the curve's normal so
 * locks lie flat like ribbons.
 */
export function tube(
  points: THREE.Vector3[],
  radius: number | ((t: number) => number),
  opts: { radial?: number; segments?: number; flat?: number; closed?: boolean; capStart?: boolean; capEnd?: boolean; up?: THREE.Vector3 } = {},
): THREE.BufferGeometry {
  const { radial = 6, segments = 10, flat = 1, closed = false, capStart = !closed, capEnd = false } = opts;
  const curve = new THREE.CatmullRomCurve3(points, closed, "centripetal");
  const frames = stableFrames(curve, segments, closed, opts.up);
  const r = typeof radius === "number" ? () => radius : radius;
  const tmp = new THREE.Vector3();
  const g = gridGeometry(
    radial,
    segments,
    (i, j, out) => {
      const t = j / segments;
      const a = (i / radial) * Math.PI * 2;
      const rr = r(t);
      curve.getPointAt(Math.min(t, 1), out);
      out.addScaledVector(frames.normals[j], Math.cos(a) * rr * flat);
      out.addScaledVector(tmp.copy(frames.binormals[j]), Math.sin(a) * rr);
      return out;
    },
    { closed: true, capStart, capEnd },
  );
  return g;
}

/** Rotation-minimising frames, seeded from an `up` hint so ribbons face outward predictably. */
function stableFrames(curve: THREE.Curve<THREE.Vector3>, segments: number, closed: boolean, up?: THREE.Vector3) {
  const tangents: THREE.Vector3[] = [];
  const normals: THREE.Vector3[] = [];
  const binormals: THREE.Vector3[] = [];
  for (let j = 0; j <= segments; j++) tangents.push(curve.getTangentAt(Math.min(j / segments, 1)).normalize());
  const seed = up ? up.clone() : new THREE.Vector3(0, 0, 1);
  if (Math.abs(seed.dot(tangents[0])) > 0.95) seed.set(1, 0, 0);
  const n0 = seed.sub(tangents[0].clone().multiplyScalar(seed.dot(tangents[0]))).normalize();
  normals.push(n0);
  binormals.push(new THREE.Vector3().crossVectors(tangents[0], n0));
  for (let j = 1; j <= segments; j++) {
    const prev = normals[j - 1];
    const t = tangents[j];
    const n = prev.clone().sub(t.clone().multiplyScalar(prev.dot(t))).normalize();
    normals.push(n);
    binormals.push(new THREE.Vector3().crossVectors(t, n));
  }
  void closed;
  return { tangents, normals, binormals };
}

/** Points along a lofted surface at a fixed angle (zips, seams, stripes). */
export function surfaceLine(rings: Ring[], theta: number, y0: number, y1: number, offset: number, count = 8): THREE.Vector3[] {
  return Array.from({ length: count + 1 }, (_, i) => ringPoint(ringAtY(rings, y0 + ((y1 - y0) * i) / count), theta, offset));
}

/** Points around a lofted surface at a fixed height (belts, trim). */
export function ringLine(rings: Ring[], y: number, offset: number, arc: [number, number] = [0, Math.PI * 2], count = 24): THREE.Vector3[] {
  const r = ringAtY(rings, y);
  const full = Math.abs(arc[1] - arc[0] - Math.PI * 2) < 1e-6;
  const n = full ? count : count + 1;
  return Array.from({ length: n }, (_, i) => ringPoint(r, arc[0] + ((arc[1] - arc[0]) * i) / count, offset));
}

/** Front-surface z of a loft at (x, y), for decals on the face. */
export function surfaceZ(rings: Ring[], x: number, y: number): number {
  const r = ringAtY(rings, y);
  const ax = Math.abs(x - (r.cx ?? 0));
  if (ax >= r.w) return r.cz ?? 0;
  let lo = 0;
  let hi = Math.PI / 2;
  const p = new THREE.Vector3();
  for (let k = 0; k < 22; k++) {
    const mid = (lo + hi) / 2;
    ringPoint(r, mid, 0, p);
    if (p.x - (r.cx ?? 0) < ax) lo = mid;
    else hi = mid;
  }
  return ringPoint(r, (lo + hi) / 2, 0, p).z;
}

/**
 * A flat 2D shape projected onto the front of a loft. `shape(u, v)` maps
 * the grid (u around/along, v across, both 0–1) to face-plane (x, y).
 */
export function decal(
  rings: Ring[],
  cols: number,
  rows: number,
  shape: (u: number, v: number) => [number, number],
  lift: number,
  closed = false,
): THREE.BufferGeometry {
  return gridGeometry(
    cols,
    rows,
    (i, j, out) => {
      const [x, y] = shape(i / cols, j / rows);
      return out.set(x, y, surfaceZ(rings, x, y) + lift);
    },
    { closed, flip: false },
  );
}

/** Filled ellipse decal (iris, pupil, highlight). */
export function ellipseDecal(rings: Ring[], cx: number, cy: number, rx: number, ry: number, lift: number, segs = 18) {
  return decal(
    rings,
    segs,
    2,
    (u, v) => {
      const a = u * Math.PI * 2;
      return [cx + Math.sin(a) * rx * v, cy + Math.cos(a) * ry * v];
    },
    lift,
    true,
  );
}

/** Elliptical arc band (lashes, mouth). Thickness tapers by `thick(u)`. */
export function arcDecal(
  rings: Ring[],
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  thick: (u: number) => number,
  lift: number,
  segs = 12,
) {
  return decal(
    rings,
    segs,
    1,
    (u, v) => {
      const a = a0 + (a1 - a0) * u;
      const k = 1 + (v - 0.5) * (thick(u) / Math.max(rx, ry));
      return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
    },
    lift,
  );
}

/** Straight-ish band between two face points (brows). */
export function stripDecal(rings: Ring[], from: [number, number], to: [number, number], thick: (u: number) => number, bend: number, lift: number, segs = 8) {
  return decal(
    rings,
    segs,
    1,
    (u, v) => {
      const x = from[0] + (to[0] - from[0]) * u;
      const y = from[1] + (to[1] - from[1]) * u + Math.sin(u * Math.PI) * bend;
      return [x, y + (v - 0.5) * thick(u)];
    },
    lift,
  );
}

/** Tracks every geometry and material a rig makes so unmount frees them all. */
export class Bag {
  private items = new Set<{ dispose(): void }>();
  add<T extends { dispose(): void }>(item: T): T {
    this.items.add(item);
    return item;
  }
  dispose() {
    for (const item of this.items) item.dispose();
    this.items.clear();
  }
}
