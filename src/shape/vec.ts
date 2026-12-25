// Vectors, turns and cameras. Matrices are nine numbers, row by row.

export type Vec3 = [number, number, number];
export type Mat3 = number[];

/** Moves a point: turn first, then slide. */
export interface Motion {
  R: Mat3;
  t: Vec3;
}

/** x right, y down, z forward. The motion takes a point in the room to the camera. */
export interface Camera extends Motion {
  /** Focal length and middle of the picture, in pixels. */
  f: number;
  cx: number;
  cy: number;
}

export const STILL: Motion = { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const subtract = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / (length(a) || 1));
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const turn = (R: Mat3, v: Vec3): Vec3 => [
  R[0] * v[0] + R[1] * v[1] + R[2] * v[2],
  R[3] * v[0] + R[4] * v[1] + R[5] * v[2],
  R[6] * v[0] + R[7] * v[1] + R[8] * v[2],
];
export const transpose = (R: Mat3): Mat3 => [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
export function multiply(A: Mat3, B: Mat3): Mat3 {
  const out: Mat3 = [];
  for (let r = 0; r < 9; r += 3) for (let c = 0; c < 3; c++) out.push(A[r] * B[c] + A[r + 1] * B[3 + c] + A[r + 2] * B[6 + c]);
  return out;
}

/** `axis` must have length 1. */
export function turnAround([x, y, z]: Vec3, angle: number): Mat3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}

/** How far apart two turns are, in degrees. */
export function degreesApart(A: Mat3, B: Mat3): number {
  let trace = 0;
  for (let i = 0; i < 9; i++) trace += A[i] * B[i];
  return (Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 180) / Math.PI;
}

export const move = (m: Motion, v: Vec3): Vec3 => add(turn(m.R, v), m.t);
/** First `b`, then `a`. */
export const chain = (a: Motion, b: Motion): Motion => ({ R: multiply(a.R, b.R), t: move(a, b.t) });
export function undo({ R, t }: Motion): Motion {
  const back = transpose(R);
  return { R: back, t: scale(turn(back, t), -1) };
}

export const positionOf = (camera: Motion): Vec3 => undo(camera).t;

/** Two directions square to `up` and to each other. */
export function levelAxes(up: Vec3): [Vec3, Vec3] {
  const a = normalize(cross(up, Math.abs(up[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]));
  return [a, cross(up, a)];
}

/** Solves a square system. `A` holds the rows one after another and is overwritten. */
export function solveSystem(A: Float64Array, b: Float64Array): Float64Array {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r * n + i]) > Math.abs(A[pivot * n + i])) pivot = r;
    if (pivot !== i) {
      for (let c = 0; c < n; c++) [A[i * n + c], A[pivot * n + c]] = [A[pivot * n + c], A[i * n + c]];
      [b[i], b[pivot]] = [b[pivot], b[i]];
    }
    for (let r = i + 1; r < n; r++) {
      const share = A[r * n + i] / A[i * n + i];
      if (!share) continue;
      for (let c = i; c < n; c++) A[r * n + c] -= share * A[i * n + c];
      b[r] -= share * b[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) b[i] -= A[i * n + c] * b[c];
    b[i] /= A[i * n + i];
  }
  return b;
}

/** The point closest to lines that start `from` some places and go some ways. */
export function nearestTo(from: Vec3[], ways: Vec3[]): Vec3 {
  const A = new Float64Array(9);
  const b = new Float64Array(3);
  ways.forEach((d, i) => {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const m = (r === c ? 1 : 0) - d[r] * d[c];
        A[r * 3 + c] += m;
        b[r] += m * from[i][c];
      }
    }
  });
  return Array.from(solveSystem(A, b)) as Vec3;
}

/** The value that `share` of the numbers stay below. */
export function percentile(values: ArrayLike<number>, share: number): number {
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.floor(share * (sorted.length - 1))];
}

/** Numbers from 0 to 1 that look random but are the same every time, so that the same scan gives the same object. */
export function dice(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}
