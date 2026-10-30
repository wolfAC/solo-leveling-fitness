import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { gridGeometry, loft, ringAtY, ringPoint, slice, tube, type Ring } from "./geometry";

/**
 * Hair and facial hair, in head-local space (origin under the chin,
 * +z = face). Each style is a scalp cap plus tapered locks merged into
 * one geometry, so a style costs one draw call.
 */

export const CRANIUM = { c: new THREE.Vector3(0, 0.16, -0.012), r: new THREE.Vector3(0.106, 0.126, 0.116) };

/** Point on the cranium ellipsoid: θ from the crown, φ = 0 at the face, +π/2 at the head's left (+x). */
export function sp(theta: number, phi: number, s = 1): THREE.Vector3 {
  const { c, r } = CRANIUM;
  return new THREE.Vector3(
    c.x + r.x * s * Math.sin(theta) * Math.sin(phi),
    c.y + r.y * s * Math.cos(theta),
    c.z + r.z * s * Math.sin(theta) * Math.cos(phi),
  );
}

function outward(p: THREE.Vector3) {
  return p.clone().sub(CRANIUM.c).normalize();
}

function cap(scale: number, tilt: number, thetaLen: number) {
  const g = new THREE.SphereGeometry(1, 26, 12, 0, Math.PI * 2, 0, thetaLen);
  g.scale(CRANIUM.r.x * scale, CRANIUM.r.y * scale, CRANIUM.r.z * scale);
  g.rotateX(tilt);
  g.translate(CRANIUM.c.x, CRANIUM.c.y, CRANIUM.c.z);
  return g;
}

/** Path across the scalp from (θ0, φ0) to (θ1, φ1), lifting from s0 to s1; `extra` appends free points (hanging hair). */
function path(th0: number, ph0: number, th1: number, ph1: number, s0: number, s1: number, extra: THREE.Vector3[] = [], n = 4) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(sp(th0 + (th1 - th0) * t, ph0 + (ph1 - ph0) * t, s0 + (s1 - s0) * t));
  }
  return pts.concat(extra);
}

/** A tapered ribbon lock, flattened against the scalp. */
function lock(points: THREE.Vector3[], r0: number, flat = 0.5, segments = 9, taper = 0.9) {
  return tube(points, (t) => r0 * Math.pow(Math.max(0, 1 - t), taper) * (0.75 + 0.25 * Math.sin(Math.min(1, t * 3) * Math.PI * 0.5)), {
    radial: 5,
    segments,
    flat,
    up: outward(points[0]),
  });
}

export interface HairCtx {
  /** Head-local z of the upper back surface, for hair hanging behind. */
  backZ: number;
  /** Head-local y of the shoulder line. */
  shoulderY: number;
}

export interface HairResult {
  hair: THREE.BufferGeometry | null;
  /** Cap tinted towards skin (buzz cut). */
  buzz: THREE.BufferGeometry | null;
  /** Hair tie. */
  tie: THREE.BufferGeometry | null;
}

const range = (n: number, a: number, b: number) => Array.from({ length: n }, (_, i) => (n === 1 ? (a + b) / 2 : a + ((b - a) * i) / (n - 1)));

export function buildHair(style: string, ctx: HairCtx): HairResult {
  const parts: THREE.BufferGeometry[] = [];
  let buzz: THREE.BufferGeometry | null = null;
  let tie: THREE.BufferGeometry | null = null;
  const { backZ, shoulderY } = ctx;

  switch (style) {
    case "short": {
      parts.push(cap(1.06, -0.42, 1.78));
      // Fringe falling to just above the brows, parted slightly off-centre.
      for (const ph of range(6, -0.85, 0.75)) parts.push(lock(path(0.55, ph * 0.5, 1.62, ph * 1.05, 1.06, 1.1), 0.03, 0.45));
      // Sides over the temples and a tapered nape.
      for (const sd of [-1, 1]) {
        parts.push(lock(path(0.9, sd * 1.3, 1.85, sd * 1.5, 1.05, 1.07), 0.032, 0.45));
        parts.push(lock(path(1.0, sd * 1.05, 1.75, sd * 1.15, 1.05, 1.08), 0.028, 0.45));
      }
      for (const ph of range(5, Math.PI - 1.1, Math.PI + 1.1)) parts.push(lock(path(1.0, ph, 2.0, ph, 1.05, 1.04), 0.036, 0.45));
      // A little crown texture.
      for (const ph of range(4, -0.6, 2.4)) parts.push(lock(path(0.25, ph, 0.75, ph + 0.15, 1.06, 1.13), 0.03, 0.5, 6));
      break;
    }
    case "spiky": {
      parts.push(cap(1.06, -0.4, 1.74));
      // Long, jagged bangs over the forehead (the Hunter look).
      for (const [i, ph] of range(6, -0.85, 0.85).entries())
        parts.push(lock(path(0.5, ph * 0.4, 1.78 - (i % 2) * 0.12, ph * 1.15, 1.07, 1.16), 0.034, 0.5, 9, 1.1));
      // Spikes radiating up and back from the crown.
      for (const th of [0.3, 0.75, 1.2]) {
        const n = th < 0.5 ? 5 : 8;
        for (const ph of range(n, 0.25, Math.PI * 2 - 0.25)) {
          if (th > 1 && Math.cos(ph) > 0.3) continue;
          parts.push(lock(path(th, ph, th + 0.6, ph, 1.04, 1.5), 0.042, 0.55, 7, 1.2));
        }
      }
      for (const sd of [-1, 1]) {
        parts.push(lock(path(1.0, sd * 1.25, 1.8, sd * 1.55, 1.05, 1.32), 0.036, 0.5, 7, 1.2));
        parts.push(lock(path(1.2, sd * 1.9, 2.05, sd * 2.1, 1.05, 1.3), 0.036, 0.5, 7, 1.2));
      }
      break;
    }
    case "swept": {
      parts.push(cap(1.05, -0.55, 1.68));
      // Quiff: locks lift off the hairline, arc over the crown and settle at the back.
      for (const ph of range(7, -0.95, 0.95)) {
        const pts = [sp(1.08, ph, 1.02), sp(0.85, ph * 0.95, 1.2), sp(0.45, ph * 0.85, 1.14), sp(0.05, ph * 0.7, 1.09)];
        // Past the crown: continue down the back (θ mirrored through the pole).
        pts.push(sp(0.45, ph * 0.6 + Math.PI, 1.07), sp(1.0, ph * 0.5 + Math.PI, 1.05));
        parts.push(lock(pts, 0.04, 0.4, 12, 0.7));
      }
      for (const sd of [-1, 1]) {
        parts.push(lock(path(1.3, sd * 1.2, 1.4, sd * 2.4, 1.07, 1.06), 0.034, 0.4, 8));
        parts.push(lock(path(1.6, sd * 1.4, 1.65, sd * 2.5, 1.06, 1.05), 0.03, 0.4, 8));
      }
      break;
    }
    case "buzz": {
      buzz = cap(1.018, -0.45, 1.8);
      break;
    }
    case "long": {
      parts.push(cap(1.07, -0.4, 1.82));
      // Centre-parted curtain fringe.
      for (const sd of [-1, 1]) {
        for (const k of [0.35, 0.7]) parts.push(lock(path(0.15, sd * 0.15, 1.7, sd * k, 1.07, 1.13), 0.034, 0.45, 9));
        // Long side locks framing the face, falling in front of the shoulders.
        for (const ph of [1.05, 1.35]) {
          const end = sp(1.9, sd * ph, 1.14);
          parts.push(
            lock(
              [sp(0.5, sd * ph * 0.8, 1.06), sp(1.3, sd * ph, 1.12), end, end.clone().add(new THREE.Vector3(sd * 0.02, -0.12, 0.01)), new THREE.Vector3(end.x + sd * 0.025, shoulderY - 0.12, end.z + 0.015)],
              0.052,
              0.4,
              12,
              0.7,
            ),
          );
        }
      }
      // A solid sheet behind, so the locks read as a mass of hair rather than strands.
      const sheet: Ring[] = [
        { y: shoulderY - 0.16, w: 0.1, df: 0.05, db: -backZ + 0.004, cz: 0 },
        { y: shoulderY - 0.02, w: 0.118, df: 0.05, db: -backZ + 0.012, cz: 0 },
        { y: 0.02, w: 0.124, df: 0.11, db: 0.138, cz: -0.016 },
        { y: 0.1, w: 0.126, df: 0.12, db: 0.138, cz: -0.016 },
        { y: 0.17, w: 0.124, df: 0.12, db: 0.134, cz: -0.014 },
        { y: 0.24, w: 0.108, df: 0.106, db: 0.12, cz: -0.012 },
        { y: 0.285, w: 0.058, df: 0.058, db: 0.064, cz: -0.012 },
        { y: 0.296, w: 0.01, df: 0.01, db: 0.01, cz: -0.012 },
      ];
      const sArc: [number, number] = [1.2, Math.PI * 2 - 1.2];
      parts.push(loft(slice(sheet, shoulderY - 0.16, 0.296, 18), { arc: sArc, radial: 18 }));
      parts.push(loft(slice(sheet, shoulderY - 0.16, 0.296, 18), { arc: sArc, radial: 18, offset: -0.006, flip: true }));
      // Back: a sheet of locks down over the shoulder blades.
      for (const ph of range(9, Math.PI - 1.3, Math.PI + 1.3)) {
        const mid = sp(1.75, ph, 1.13);
        parts.push(
          lock(
            [sp(0.45, ph, 1.06), sp(1.2, ph, 1.12), mid, new THREE.Vector3(mid.x * 1.05, shoulderY, Math.min(mid.z, backZ - 0.02)), new THREE.Vector3(mid.x * 1.1, shoulderY - 0.17, backZ - 0.015)],
            0.064,
            0.38,
            12,
            0.6,
          ),
        );
      }
      break;
    }
    case "ponytail": {
      parts.push(cap(1.04, -0.45, 1.78));
      // Side-swept fringe.
      for (const [a, b] of [[-0.5, 0.55], [-0.15, 0.85], [-0.8, 0.2]]) parts.push(lock(path(0.45, a, 1.55, b, 1.05, 1.1), 0.032, 0.45));
      for (const sd of [-1, 1]) parts.push(lock(path(1.1, sd * 1.3, 1.9, sd * 1.45, 1.04, 1.06), 0.028, 0.45));
      const knot = sp(1.15, Math.PI, 1.07);
      const t = new THREE.TorusGeometry(0.026, 0.009, 6, 14);
      t.rotateX(-0.9);
      t.translate(knot.x, knot.y, knot.z - 0.004);
      tie = t;
      // The tail: a bundle of locks sweeping back, then down the upper back.
      for (const [dx, dz, r] of [[0, 0, 0.05], [0.018, 0.008, 0.04], [-0.018, 0.008, 0.04], [0, -0.012, 0.038]]) {
        const p0 = knot.clone().add(new THREE.Vector3(dx * 0.4, 0, -0.01));
        parts.push(
          lock(
            [
              p0,
              p0.clone().add(new THREE.Vector3(dx, 0.01, -0.06 + dz)),
              new THREE.Vector3(knot.x + dx * 1.6, knot.y - 0.1, Math.min(knot.z - 0.09, backZ - 0.03) + dz),
              new THREE.Vector3(knot.x + dx * 1.8, shoulderY - 0.05, backZ - 0.04 + dz),
              new THREE.Vector3(knot.x + dx * 1.2, shoulderY - 0.17, backZ - 0.025 + dz),
            ],
            r,
            0.75,
            12,
            0.8,
          ),
        );
      }
      break;
    }
    case "bob": {
      parts.push(cap(1.07, -0.35, 1.6));
      // Rounded shell to the jaw, open over the face; the ends tuck under.
      const shell: Ring[] = [
        { y: 0.02, w: 0.112, df: 0.11, db: 0.124, cz: -0.016 },
        { y: 0.045, w: 0.128, df: 0.12, db: 0.138, cz: -0.018 },
        { y: 0.1, w: 0.132, df: 0.124, db: 0.142, cz: -0.016 },
        { y: 0.17, w: 0.13, df: 0.124, db: 0.14, cz: -0.014 },
        { y: 0.24, w: 0.113, df: 0.11, db: 0.124, cz: -0.012 },
        { y: 0.285, w: 0.06, df: 0.06, db: 0.066, cz: -0.012 },
        { y: 0.296, w: 0.01, df: 0.01, db: 0.01, cz: -0.012 },
      ];
      parts.push(loft(slice(shell, 0.02, 0.296, 14), { arc: [0.78, Math.PI * 2 - 0.78], radial: 22 }));
      parts.push(loft(slice(shell, 0.02, 0.296, 14), { arc: [0.78, Math.PI * 2 - 0.78], radial: 22, offset: -0.006, flip: true }));
      // Blunt fringe.
      const fringe: Ring[] = [
        { y: 0.148, w: 0.112, df: 0.118, db: 0.12, cz: -0.012 },
        { y: 0.2, w: 0.12, df: 0.124, db: 0.13, cz: -0.012 },
        { y: 0.26, w: 0.098, df: 0.104, db: 0.11, cz: -0.012 },
      ];
      parts.push(loft(slice(fringe, 0.148, 0.26, 5), { arc: [-0.95, 0.95], radial: 14, capStart: false }));
      parts.push(loft(slice(fringe, 0.148, 0.26, 5), { arc: [-0.95, 0.95], radial: 14, offset: -0.006, flip: true }));
      break;
    }
    default:
      break;
  }
  return { hair: parts.length ? mergeAll(parts) : null, buzz, tie };
}

function mergeAll(parts: THREE.BufferGeometry[]) {
  for (const p of parts) {
    if (!p.index) throw new Error("hair parts must be indexed");
    if (!p.getAttribute("uv")) p.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((p.getAttribute("position").count * 2) | 0), 2));
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged ?? new THREE.BufferGeometry();
}

/* ---------------------------------------------------------------- face hair */

export interface FaceHairResult {
  beard: THREE.BufferGeometry | null;
  stubble: THREE.BufferGeometry | null;
}

/** A shell over the lower face between per-angle heights, pushed out by `thick(θ, v)`. */
function jawShell(head: Ring[], a0: number, a1: number, yBot: (th: number) => number, yTop: (th: number) => number, thick: (th: number, v: number) => number, cols = 22, rows = 6) {
  return gridGeometry(
    cols,
    rows,
    (i, j, out) => {
      const th = a0 + ((a1 - a0) * i) / cols;
      const v = j / rows;
      const y = yBot(th) + (yTop(th) - yBot(th)) * v;
      return ringPoint(ringAtY(head, y), th, thick(th, v), out);
    },
    { closed: false },
  );
}

const ss = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

function moustache(head: Ring[], mouthY: number, thin: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const z = (x: number, y: number) => ringPoint(ringAtY(head, y), Math.asin(Math.min(1, x / ringAtY(head, y).w)), 0).z;
  for (const sd of [-1, 1]) {
    const pts = [
      new THREE.Vector3(sd * 0.002, mouthY + 0.019, z(0.002, mouthY + 0.019) + 0.004),
      new THREE.Vector3(sd * 0.016, mouthY + 0.017, z(0.016, mouthY + 0.017) + 0.005),
      new THREE.Vector3(sd * 0.03, mouthY + 0.008, z(0.03, mouthY + 0.008) + 0.004),
      new THREE.Vector3(sd * 0.037, mouthY - 0.006, z(0.037, mouthY - 0.006) + 0.002),
    ];
    parts.push(lock(pts, thin ? 0.0055 : 0.009, 0.55, 8, 0.6));
  }
  return parts;
}

export function buildFacialHair(kind: string, head: Ring[], mouthY: number, heavy: number): FaceHairResult {
  const parts: THREE.BufferGeometry[] = [];
  let stubble: THREE.BufferGeometry | null = null;
  const side = (th: number) => Math.abs(th);
  switch (kind) {
    case "stubble":
      stubble = jawShell(
        head,
        -1.75,
        1.75,
        () => 0.004,
        (th) => mouthY + 0.026 + 0.05 * ss(0.8, 1.7, side(th)) - 0.012 * ss(0.15, 0.5, side(th)) * (1 - ss(0.8, 1.2, side(th))),
        () => 0.0012,
        26,
        6,
      );
      break;
    case "moustache":
      parts.push(...moustache(head, mouthY, false));
      break;
    case "goatee":
      parts.push(jawShell(head, -0.6, 0.6, () => 0.002, () => mouthY - 0.012, (th, v) => 0.004 + 0.01 * (1 - v) * (1 - ss(0.3, 0.6, side(th))), 12, 5));
      parts.push(lock([new THREE.Vector3(0, 0.012, ringAtY(head, 0.012).cz! + ringAtY(head, 0.012).df), new THREE.Vector3(0, -0.012, ringAtY(head, 0.0).cz! + 0.012), new THREE.Vector3(0, -0.032, ringAtY(head, 0).cz! + 0.006)], 0.016, 0.7, 6, 1));
      parts.push(...moustache(head, mouthY, true));
      for (const sd of [-1, 1]) {
        const y0 = mouthY - 0.004;
        const pts = [0, 1, 2].map((k) => {
          const y = y0 - k * 0.017;
          const x = sd * (0.033 - k * 0.006);
          const r = ringAtY(head, y);
          return ringPoint(r, Math.asin(Math.min(1, Math.abs(x) / r.w)) * sd, 0.003);
        });
        parts.push(lock(pts, 0.005, 0.5, 6, 0.4));
      }
      break;
    case "short-beard":
    case "full-beard": {
      const full = kind === "full-beard";
      const top = (th: number) => {
        const s = side(th);
        const front = mouthY - 0.011;
        const cheek = full ? 0.112 : 0.098;
        return front + (cheek - front) * ss(0.35, 1.1, s) + (full ? 0.02 : 0.012) * ss(1.3, 1.75, s);
      };
      const thick = (th: number, v: number) => {
        const s = side(th);
        const bulk = full ? 0.01 + 0.028 * Math.pow(1 - v, 1.4) * (1 - ss(0.7, 1.7, s)) : 0.006 + 0.007 * (1 - v);
        return bulk * (1 - 0.4 * ss(1.4, 1.8, s));
      };
      parts.push(jawShell(head, -1.8, 1.8, () => 0.0, top, thick, 26, 7));
      if (full) {
        // Volume hanging below the chin.
        const r0 = ringAtY(head, 0.0);
        const g = new THREE.SphereGeometry(1, 16, 10);
        g.scale(0.062 + heavy * 0.02, 0.05, 0.058);
        g.translate(0, -0.004, (r0.cz ?? 0) - 0.008);
        parts.push(g);
      }
      parts.push(...moustache(head, mouthY, false));
      break;
    }
    default:
      break;
  }
  return { beard: parts.length ? mergeAll(parts) : null, stubble };
}
