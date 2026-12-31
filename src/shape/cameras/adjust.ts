// Fine-tunes all cameras and all points of the room together, so that every
// point appears where it was seen (bundle adjustment: Levenberg and Marquardt's
// method, with the points eliminated first). Takes the place of ba.js in
// Splat.js (MIT, Stratum1 GmbH), which this follows step by step. That one keeps
// its numbers in small lists made anew for every point, which took an iPhone
// 8 of the 10 seconds that finding the cameras took.

import { multiply, turnAround, type Mat3, type Vec3 } from '../vec';

export interface Problem {
  /** Changed in place. The first one stays where it is. */
  cams: { R: Mat3; t: Vec3 }[];
  /** Changed in place. */
  points: Vec3[];
  /** Which camera saw which point, and where, in pixels. */
  obs: { ci: number; pi: number; u: number; v: number }[];
  /** Focal length and the middle of the picture, for all cameras alike. */
  f: number;
  cx: number;
  cy: number;
  camRig?: unknown;
}

export interface AdjustOptions {
  maxIters?: number;
  /** Pixels off beyond which a sighting pulls no harder. */
  huberPx?: number;
  /** Whether to find the lens distortion too. */
  refineDistortion?: boolean;
  refineF?: boolean;
  refineAspect?: boolean;
  yieldFn?: unknown;
  log?(line: string): void;
}

export interface Adjusted {
  fScale: number;
  f: number;
  k1: number;
  k2: number;
  aspect: number;
  rmsBefore: number;
  rmsAfter: number;
  iters: number;
}

/** All numbers in plain rows, which phones go through fastest. For the same reason nothing here takes lists apart (`const [a, b] = …`) for every point: Safari needs longer for that than for the calculation. */
interface State {
  /** Per camera: nine numbers of its turn, then three of its slide. */
  cameras: Float64Array;
  /** Three per point. */
  points: Float64Array;
  /** The focal length and the two distortion numbers. */
  lens: Float64Array;
}

/** What was seen, sorted by point. */
interface Seen {
  count: number;
  camera: Int32Array;
  point: Int32Array;
  at: Float64Array;
  /** Where the sightings of every point start. One longer than there are points. */
  start: Int32Array;
  cx: number;
  cy: number;
}

/** How each sighting changes with the point (2 by 3), the camera (2 by 6) and the lens (2 by `lens`), and how far off it is. */
interface Slopes {
  valid: Uint8Array;
  point: Float64Array;
  camera: Float64Array;
  lens: Float64Array;
  off: Float64Array;
}

const CAMERA = 6;
const BEHIND = 1e-6;
/**
 * How careful the first step is, and which share of the error a step has to
 * take away for another one. Splat.js has 1e-3 and 1e-5. On eight real scans,
 * also poor ones, these took 40% less time, and the last cameras were as close
 * to where 60 steps put them: within 0.002 degrees, against 0.006. Starting at
 * 1e-6 failed when there were only 12 cameras.
 */
const CAUTION = 1e-5;
const ENOUGH = 1e-4;

export function bundleAdjust(problem: Problem, options: AdjustOptions = {}): Adjusted {
  const { maxIters = 25, huberPx: huber = 1.5, refineDistortion = true, refineF = true, log = () => {} } = options;
  if (problem.camRig || options.refineAspect || (refineDistortion && !refineF) || options.yieldFn) throw new Error('adjust.ts cannot do that');
  /** Numbers of the lens that are looked for: the focal length, and perhaps two for distortion. None when the lens is known. */
  const lenses = refineDistortion ? 3 : refineF ? 1 : 0;
  const seen = sortByPoint(problem);
  let state = stateOf(problem);
  const N = (problem.cams.length - 1) * CAMERA + lenses;
  const slopes: Slopes = {
    valid: new Uint8Array(seen.count),
    point: new Float64Array(seen.count * 6),
    camera: new Float64Array(seen.count * 12),
    lens: new Float64Array(seen.count * 2 * lenses),
    off: new Float64Array(seen.count * 2),
  };
  const [H, g] = [new Float64Array(N * N), new Float64Array(N)];
  const inverses = new Float64Array(problem.points.length * 9);
  const pulls = new Float64Array(problem.points.length * 3);

  const before = costOf(state, seen, huber);
  let { cost } = before;
  let { rms } = before;
  let caution = CAUTION;
  let iters = 0;
  while (iters < maxIters) {
    iters++;
    H.fill(0);
    g.fill(0);
    findSlopes(state, seen, huber, lenses, slopes);
    foldPoints(seen, slopes, lenses, caution, H, g, N, inverses, pulls);
    for (let a = 0; a < N; a++) {
      H[a * N + a] = H[a * N + a] * (1 + caution) + 1e-9;
      g[a] = -g[a];
    }
    if (!solve(H, g, N)) {
      caution *= 10;
      if (caution > 1e8) break;
      continue;
    }
    const next = moved(state, seen, slopes, lenses, g, inverses, pulls);
    const now = costOf(next, seen, huber);
    if (now.cost < cost) {
      const gained = 1 - now.cost / cost;
      ({ cost, rms } = now);
      state = next;
      caution = Math.max(1e-9, caution / 3);
      log(`  BA iter ${iters}: rms ${rms.toFixed(3)}px`);
      if (gained < ENOUGH) break;
    } else {
      caution *= 10;
      if (caution > 1e8) break;
    }
  }

  const { cameras, points, lens } = state;
  problem.cams.forEach((camera, c) => {
    camera.R = Array.from(cameras.subarray(c * 12, c * 12 + 9));
    camera.t = Array.from(cameras.subarray(c * 12 + 9, c * 12 + 12)) as Vec3;
  });
  problem.points.forEach((_, p) => { problem.points[p] = [points[p * 3], points[p * 3 + 1], points[p * 3 + 2]]; });
  return { fScale: lens[0] / problem.f, f: lens[0], k1: lens[1], k2: lens[2], aspect: 1, rmsBefore: before.rms, rmsAfter: rms, iters };
}

function stateOf({ cams, points, f }: Problem): State {
  const state = { cameras: new Float64Array(cams.length * 12), points: new Float64Array(points.length * 3), lens: Float64Array.of(f, 0, 0) };
  cams.forEach(({ R, t }, c) => {
    state.cameras.set(R, c * 12);
    state.cameras.set(t, c * 12 + 9);
  });
  points.forEach((point, p) => state.points.set(point, p * 3));
  return state;
}

function sortByPoint({ points, obs, cx, cy }: Problem): Seen {
  const start = new Int32Array(points.length + 1);
  for (const { pi } of obs) start[pi + 1]++;
  for (let p = 0; p < points.length; p++) start[p + 1] += start[p];
  const next = start.slice();
  const seen = { count: obs.length, camera: new Int32Array(obs.length), point: new Int32Array(obs.length), at: new Float64Array(obs.length * 2), start, cx, cy };
  for (const { ci, pi, u, v } of obs) {
    const o = next[pi]++;
    seen.camera[o] = ci;
    seen.point[o] = pi;
    seen.at[o * 2] = u;
    seen.at[o * 2 + 1] = v;
  }
  return seen;
}

/** How far off everything is: together, with large errors counting less, and on average. */
function costOf({ cameras, points, lens }: State, { count, camera, point, at, cx, cy }: Seen, huber: number): { cost: number; rms: number } {
  const [f, k1, k2] = [lens[0], lens[1], lens[2]];
  let cost = 0;
  let sum = 0;
  let valid = 0;
  for (let o = 0; o < count; o++) {
    const c = camera[o] * 12;
    const p = point[o] * 3;
    const px = points[p];
    const py = points[p + 1];
    const pz = points[p + 2];
    const z = cameras[c + 6] * px + cameras[c + 7] * py + cameras[c + 8] * pz + cameras[c + 11];
    if (z <= BEHIND) {
      cost += huber * 10;
      continue;
    }
    const x = (cameras[c] * px + cameras[c + 1] * py + cameras[c + 2] * pz + cameras[c + 9]) / z;
    const y = (cameras[c + 3] * px + cameras[c + 4] * py + cameras[c + 5] * pz + cameras[c + 10]) / z;
    const r2 = x * x + y * y;
    const bend = 1 + k1 * r2 + k2 * r2 * r2;
    const du = f * x * bend + cx - at[o * 2];
    const dv = f * y * bend + cy - at[o * 2 + 1];
    const e = Math.sqrt(du * du + dv * dv);
    cost += e <= huber ? 0.5 * e * e : huber * (e - 0.5 * huber);
    sum += du * du + dv * dv;
    valid++;
  }
  return { cost, rms: Math.sqrt(sum / Math.max(1, valid)) };
}

function findSlopes({ cameras, points, lens }: State, { count, camera, point, at, cx, cy }: Seen, huber: number, lenses: number, slopes: Slopes): void {
  const f = lens[0];
  const k1 = lens[1];
  const k2 = lens[2];
  const { valid, point: Jp, camera: Jc, lens: Jl, off } = slopes;
  for (let o = 0; o < count; o++) {
    const c = camera[o] * 12;
    const p = point[o] * 3;
    const r0 = cameras[c];
    const r1 = cameras[c + 1];
    const r2 = cameras[c + 2];
    const r3 = cameras[c + 3];
    const r4 = cameras[c + 4];
    const r5 = cameras[c + 5];
    const r6 = cameras[c + 6];
    const r7 = cameras[c + 7];
    const r8 = cameras[c + 8];
    const tx = cameras[c + 9];
    const ty = cameras[c + 10];
    const tz = cameras[c + 11];
    const X = points[p];
    const Y = points[p + 1];
    const Z = points[p + 2];
    const z = r6 * X + r7 * Y + r8 * Z + tz;
    if (z <= BEHIND) {
      valid[o] = 0;
      continue;
    }
    valid[o] = 1;
    const x = r0 * X + r1 * Y + r2 * Z + tx;
    const y = r3 * X + r4 * Y + r5 * Z + ty;
    const xp = x / z;
    const yp = y / z;
    const q = xp * xp + yp * yp;
    const bend = 1 + k1 * q + k2 * q * q;
    const du = f * xp * bend + cx - at[o * 2];
    const dv = f * yp * bend + cy - at[o * 2 + 1];
    const e = Math.sqrt(du * du + dv * dv);
    const w = Math.sqrt(e <= huber ? 1 : huber / e);
    const kp = k1 + 2 * k2 * q;
    const d00 = bend + 2 * xp * xp * kp;
    const d01 = 2 * xp * yp * kp;
    const d11 = bend + 2 * yp * yp * kp;
    const iz = 1 / z;
    // What a small move of the point, as the camera sees it, does to the two pixel numbers.
    const a00 = f * d00 * iz;
    const a01 = f * d01 * iz;
    const a02 = -f * (d00 * xp + d01 * yp) * iz;
    const a10 = f * d01 * iz;
    const a11 = f * d11 * iz;
    const a12 = -f * (d01 * xp + d11 * yp) * iz;
    const i = o * 6;
    Jp[i] = w * (a00 * r0 + a01 * r3 + a02 * r6);
    Jp[i + 1] = w * (a00 * r1 + a01 * r4 + a02 * r7);
    Jp[i + 2] = w * (a00 * r2 + a01 * r5 + a02 * r8);
    Jp[i + 3] = w * (a10 * r0 + a11 * r3 + a12 * r6);
    Jp[i + 4] = w * (a10 * r1 + a11 * r4 + a12 * r7);
    Jp[i + 5] = w * (a10 * r2 + a11 * r5 + a12 * r8);
    if (c) {
      const px = x - tx;
      const py = y - ty;
      const pz = z - tz;
      const j = o * 12;
      Jc[j] = w * (-a01 * pz + a02 * py);
      Jc[j + 1] = w * (a00 * pz - a02 * px);
      Jc[j + 2] = w * (-a00 * py + a01 * px);
      Jc[j + 3] = w * a00;
      Jc[j + 4] = w * a01;
      Jc[j + 5] = w * a02;
      Jc[j + 6] = w * (-a11 * pz + a12 * py);
      Jc[j + 7] = w * (a10 * pz - a12 * px);
      Jc[j + 8] = w * (-a10 * py + a11 * px);
      Jc[j + 9] = w * a10;
      Jc[j + 10] = w * a11;
      Jc[j + 11] = w * a12;
    }
    const l = o * 2 * lenses;
    if (lenses) {
      Jl[l] = w * f * (xp * bend);
      Jl[l + lenses] = w * f * (yp * bend);
    }
    if (lenses > 1) {
      Jl[l + 1] = w * f * xp * q;
      Jl[l + 2] = w * f * xp * q * q;
      Jl[l + 4] = w * f * yp * q;
      Jl[l + 5] = w * f * yp * q * q;
    }
    off[o * 2] = w * du;
    off[o * 2 + 1] = w * dv;
  }
}

/** Adds up what the sightings say about the cameras and the lens, with every point's own say taken out. Only the half of `H` below the diagonal is filled. */
function foldPoints(seen: Seen, slopes: Slopes, lenses: number, caution: number, H: Float64Array, g: Float64Array, N: number, inverses: Float64Array, pulls: Float64Array): void {
  const { start, camera } = seen;
  const most = start.reduce((sum, from, p) => (p ? Math.max(sum, from - start[p - 1]) : 0), 0);
  // For the sightings of one point: camera against point (6 by 3), and that times the point's inverse.
  const Wc = new Float64Array(most * 18);
  const Xc = new Float64Array(most * 18);
  const base = new Int32Array(most);
  const Wl = new Float64Array(lenses * 3);
  const Xl = new Float64Array(lenses * 3);
  for (let p = 0; p + 1 < start.length; p++) {
    if (!invertPoint(start[p], start[p + 1], slopes, caution, p, inverses, pulls)) continue;
    const n = weighPoint(start[p], start[p + 1], camera, slopes, lenses, H, g, N, Wc, Wl, base);
    timesInverse(Wc, n * 6, inverses, p * 9, Xc);
    timesInverse(Wl, lenses, inverses, p * 9, Xl);
    takeOut(n, lenses, Wc, Xc, Wl, Xl, base, H, g, N, pulls, p * 3);
  }
}

/** The 3 by 3 numbers that say how firmly a point is held, inverted, and which way it is pulled. False when nothing holds it. */
function invertPoint(from: number, to: number, { valid, point: Jp, off }: Slopes, caution: number, p: number, inverses: Float64Array, pulls: Float64Array): boolean {
  let any = false;
  let v0 = 0;
  let v1 = 0;
  let v2 = 0;
  let v4 = 0;
  let v5 = 0;
  let v8 = 0;
  let g0 = 0;
  let g1 = 0;
  let g2 = 0;
  for (let o = from; o < to; o++) {
    if (!valid[o]) continue;
    any = true;
    const a = Jp[o * 6];
    const b = Jp[o * 6 + 1];
    const c = Jp[o * 6 + 2];
    const d = Jp[o * 6 + 3];
    const e = Jp[o * 6 + 4];
    const f = Jp[o * 6 + 5];
    const u = off[o * 2];
    const v = off[o * 2 + 1];
    g0 += a * u + d * v;
    g1 += b * u + e * v;
    g2 += c * u + f * v;
    v0 += a * a + d * d;
    v1 += a * b + d * e;
    v2 += a * c + d * f;
    v4 += b * b + e * e;
    v5 += b * c + e * f;
    v8 += c * c + f * f;
  }
  v0 *= 1 + caution;
  v4 *= 1 + caution;
  v8 *= 1 + caution;
  const det = v0 * (v4 * v8 - v5 * v5) - v1 * (v1 * v8 - v5 * v2) + v2 * (v1 * v5 - v4 * v2);
  const i = p * 9;
  if (!any || Math.abs(det) < 1e-20) {
    inverses.fill(0, i, i + 9);
    return false;
  }
  const id = 1 / det;
  inverses[i] = (v4 * v8 - v5 * v5) * id;
  inverses[i + 1] = (v2 * v5 - v1 * v8) * id;
  inverses[i + 2] = (v1 * v5 - v2 * v4) * id;
  inverses[i + 3] = (v5 * v2 - v1 * v8) * id;
  inverses[i + 4] = (v0 * v8 - v2 * v2) * id;
  inverses[i + 5] = (v2 * v1 - v0 * v5) * id;
  inverses[i + 6] = (v1 * v5 - v4 * v2) * id;
  inverses[i + 7] = (v1 * v2 - v0 * v5) * id;
  inverses[i + 8] = (v0 * v4 - v1 * v1) * id;
  pulls[p * 3] = g0;
  pulls[p * 3 + 1] = g1;
  pulls[p * 3 + 2] = g2;
  return true;
}

/** Adds what the sightings of one point say directly, and fills `Wc` and `base` for each camera but the first, and `Wl` for all together. Returns how many cameras. */
function weighPoint(from: number, to: number, camera: Int32Array, { valid, point: Jp, camera: Jc, lens: Jl, off }: Slopes, lenses: number, H: Float64Array, g: Float64Array, N: number, Wc: Float64Array, Wl: Float64Array, base: Int32Array): number {
  const lens = N - lenses;
  let n = 0;
  Wl.fill(0);
  for (let o = from; o < to; o++) {
    if (!valid[o]) continue;
    const u = off[o * 2];
    const v = off[o * 2 + 1];
    const j = o * 12;
    const i = o * 6;
    const l = o * 2 * lenses;
    if (camera[o]) {
      const at = (camera[o] - 1) * CAMERA;
      base[n] = at;
      for (let a = 0; a < 6; a++) {
        const top = Jc[j + a];
        const low = Jc[j + 6 + a];
        const w = (n * 6 + a) * 3;
        Wc[w] = top * Jp[i] + low * Jp[i + 3];
        Wc[w + 1] = top * Jp[i + 1] + low * Jp[i + 4];
        Wc[w + 2] = top * Jp[i + 2] + low * Jp[i + 5];
        g[at + a] += top * u + low * v;
        const row = (at + a) * N + at;
        for (let b = 0; b <= a; b++) H[row + b] += top * Jc[j + b] + low * Jc[j + 6 + b];
        for (let b = 0; b < lenses; b++) H[(lens + b) * N + at + a] += top * Jl[l + b] + low * Jl[l + lenses + b];
      }
      n++;
    }
    for (let a = 0; a < lenses; a++) {
      const top = Jl[l + a];
      const low = Jl[l + lenses + a];
      Wl[a * 3] += top * Jp[i] + low * Jp[i + 3];
      Wl[a * 3 + 1] += top * Jp[i + 1] + low * Jp[i + 4];
      Wl[a * 3 + 2] += top * Jp[i + 2] + low * Jp[i + 5];
      g[lens + a] += top * u + low * v;
      for (let b = 0; b <= a; b++) H[(lens + a) * N + lens + b] += top * Jl[l + b] + low * Jl[l + lenses + b];
    }
  }
  return n;
}

function timesInverse(W: Float64Array, rows: number, inverses: Float64Array, i: number, out: Float64Array): void {
  const i0 = inverses[i];
  const i1 = inverses[i + 1];
  const i2 = inverses[i + 2];
  const i3 = inverses[i + 3];
  const i4 = inverses[i + 4];
  const i5 = inverses[i + 5];
  const i6 = inverses[i + 6];
  const i7 = inverses[i + 7];
  const i8 = inverses[i + 8];
  for (let w = 0; w < rows * 3; w += 3) {
    const a = W[w];
    const b = W[w + 1];
    const c = W[w + 2];
    out[w] = a * i0 + b * i3 + c * i6;
    out[w + 1] = a * i1 + b * i4 + c * i7;
    out[w + 2] = a * i2 + b * i5 + c * i8;
  }
}

/** Takes one point's own say out of the cameras and the lens it was seen with. */
function takeOut(n: number, lenses: number, Wc: Float64Array, Xc: Float64Array, Wl: Float64Array, Xl: Float64Array, base: Int32Array, H: Float64Array, g: Float64Array, N: number, pulls: Float64Array, p: number): void {
  const lens = N - lenses;
  const p0 = pulls[p];
  const p1 = pulls[p + 1];
  const p2 = pulls[p + 2];
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 6; a++) {
      const x = (i * 6 + a) * 3;
      const x0 = Xc[x];
      const x1 = Xc[x + 1];
      const x2 = Xc[x + 2];
      const row = (base[i] + a) * N;
      g[base[i] + a] -= x0 * p0 + x1 * p1 + x2 * p2;
      // A track names its cameras in any order, and only the half below the diagonal counts.
      for (let j = 0; j < n; j++) {
        if (base[j] > base[i]) continue;
        const to = row + base[j];
        const w = j * 18;
        H[to] -= x0 * Wc[w] + x1 * Wc[w + 1] + x2 * Wc[w + 2];
        H[to + 1] -= x0 * Wc[w + 3] + x1 * Wc[w + 4] + x2 * Wc[w + 5];
        H[to + 2] -= x0 * Wc[w + 6] + x1 * Wc[w + 7] + x2 * Wc[w + 8];
        H[to + 3] -= x0 * Wc[w + 9] + x1 * Wc[w + 10] + x2 * Wc[w + 11];
        H[to + 4] -= x0 * Wc[w + 12] + x1 * Wc[w + 13] + x2 * Wc[w + 14];
        H[to + 5] -= x0 * Wc[w + 15] + x1 * Wc[w + 16] + x2 * Wc[w + 17];
      }
    }
  }
  for (let a = 0; a < lenses; a++) {
    const x0 = Xl[a * 3];
    const x1 = Xl[a * 3 + 1];
    const x2 = Xl[a * 3 + 2];
    const row = (lens + a) * N;
    g[lens + a] -= x0 * p0 + x1 * p1 + x2 * p2;
    for (let j = 0; j < n; j++) {
      const to = row + base[j];
      for (let b = 0; b < 6; b++) {
        const w = (j * 6 + b) * 3;
        H[to + b] -= x0 * Wc[w] + x1 * Wc[w + 1] + x2 * Wc[w + 2];
      }
    }
    for (let b = 0; b <= a; b++) H[row + lens + b] -= x0 * Wl[b * 3] + x1 * Wl[b * 3 + 1] + x2 * Wl[b * 3 + 2];
  }
}

/** Solves H x = g by Cholesky's method and leaves x in `g`. Reads only the half below the diagonal. False when there is no answer. */
export function solve(H: Float64Array, g: Float64Array, n: number): boolean {
  for (let i = 0; i < n; i++) {
    const row = i * n;
    let j = 0;
    // Four at a time, which phones do in less than half the time.
    for (; j + 4 <= i; j += 4) {
      const r0 = j * n;
      const r1 = r0 + n;
      const r2 = r1 + n;
      const r3 = r2 + n;
      let s0 = H[row + j];
      let s1 = H[row + j + 1];
      let s2 = H[row + j + 2];
      let s3 = H[row + j + 3];
      for (let k = 0; k < j; k++) {
        const v = H[row + k];
        s0 -= v * H[r0 + k];
        s1 -= v * H[r1 + k];
        s2 -= v * H[r2 + k];
        s3 -= v * H[r3 + k];
      }
      s0 /= H[r0 + j];
      s1 = (s1 - s0 * H[r1 + j]) / H[r1 + j + 1];
      s2 = (s2 - s0 * H[r2 + j] - s1 * H[r2 + j + 1]) / H[r2 + j + 2];
      s3 = (s3 - s0 * H[r3 + j] - s1 * H[r3 + j + 1] - s2 * H[r3 + j + 2]) / H[r3 + j + 3];
      H[row + j] = s0;
      H[row + j + 1] = s1;
      H[row + j + 2] = s2;
      H[row + j + 3] = s3;
    }
    for (; j <= i; j++) {
      const other = j * n;
      let s = H[row + j];
      for (let k = 0; k < j; k++) s -= H[row + k] * H[other + k];
      if (i !== j) H[row + j] = s / H[other + j];
      else if (s <= 0) return false;
      else H[row + i] = Math.sqrt(s);
    }
  }
  for (let i = 0; i < n; i++) {
    let s = g[i];
    for (let k = 0; k < i; k++) s -= H[i * n + k] * g[k];
    g[i] = s / H[i * n + i];
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = g[i];
    for (let k = i + 1; k < n; k++) s -= H[k * n + i] * g[k];
    g[i] = s / H[i * n + i];
  }
  return true;
}

/** Everything moved by `step`, which is for the cameras and the lens. What it means for the points follows from that. */
function moved({ cameras, points, lens }: State, { start, camera }: Seen, { valid, point: Jp, camera: Jc, lens: Jl }: Slopes, lenses: number, step: Float64Array, inverses: Float64Array, pulls: Float64Array): State {
  const next = { cameras: cameras.slice(), points: points.slice(), lens: lens.slice() };
  const lensAt = step.length - lenses;
  for (let c = 1; c * 12 < cameras.length; c++) {
    const s = (c - 1) * CAMERA;
    const x = step[s];
    const y = step[s + 1];
    const z = step[s + 2];
    const angle = Math.sqrt(x * x + y * y + z * z);
    if (angle >= 1e-12) next.cameras.set(multiply(turnAround([x / angle, y / angle, z / angle], angle), Array.from(cameras.subarray(c * 12, c * 12 + 9))), c * 12);
    for (let k = 0; k < 3; k++) next.cameras[c * 12 + 9 + k] += step[s + 3 + k];
  }
  if (lenses) next.lens[0] *= Math.exp(step[lensAt]);
  if (lenses > 1) {
    next.lens[1] += step[lensAt + 1];
    next.lens[2] += step[lensAt + 2];
  }
  for (let p = 0; p + 1 < start.length; p++) {
    let r0 = pulls[p * 3];
    let r1 = pulls[p * 3 + 1];
    let r2 = pulls[p * 3 + 2];
    for (let o = start[p]; o < start[p + 1]; o++) {
      if (!valid[o]) continue;
      let u = 0;
      let v = 0;
      if (camera[o]) {
        const s = (camera[o] - 1) * CAMERA;
        for (let a = 0; a < 6; a++) {
          u += Jc[o * 12 + a] * step[s + a];
          v += Jc[o * 12 + 6 + a] * step[s + a];
        }
      }
      for (let a = 0; a < lenses; a++) {
        u += Jl[o * 2 * lenses + a] * step[lensAt + a];
        v += Jl[o * 2 * lenses + lenses + a] * step[lensAt + a];
      }
      r0 += Jp[o * 6] * u + Jp[o * 6 + 3] * v;
      r1 += Jp[o * 6 + 1] * u + Jp[o * 6 + 4] * v;
      r2 += Jp[o * 6 + 2] * u + Jp[o * 6 + 5] * v;
    }
    const i = p * 9;
    next.points[p * 3] -= inverses[i] * r0 + inverses[i + 1] * r1 + inverses[i + 2] * r2;
    next.points[p * 3 + 1] -= inverses[i + 3] * r0 + inverses[i + 4] * r1 + inverses[i + 5] * r2;
    next.points[p * 3 + 2] -= inverses[i + 6] * r0 + inverses[i + 7] * r1 + inverses[i + 8] * r2;
  }
  return next;
}
