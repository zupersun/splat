// Where a camera must be to see three known points in three given directions.
// Follows p3pBearings in Splat.js (MIT, Stratum1 GmbH) step by step and gives
// the same numbers to the last bit. That one makes small lists and calls
// Math.hypot in its innermost loops, and putting pictures together by their
// print asks it some hundred thousand times.

import type { Mat3, Vec3 } from '../vec';

export interface Stand {
  /** Takes directions in the room to directions from the camera. */
  R: Mat3;
  /** Where the camera is. */
  C: Vec3;
}

/** All places that explain it, up to four. None when the points are in line. `ways` have length 1. */
export function standsFor(points: Vec3[], ways: Vec3[]): Stand[] {
  const [P, Q, S] = points;
  const [p, q, s] = ways;
  const a = Math.hypot(Q[0] - S[0], Q[1] - S[1], Q[2] - S[2]);
  const b = Math.hypot(P[0] - S[0], P[1] - S[1], P[2] - S[2]);
  const c = Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]);
  if (a < 1e-12 || b < 1e-12 || c < 1e-12) return [];
  const [d0, d1, d2] = [P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]];
  const [e0, e1, e2] = [P[0] - S[0], P[1] - S[1], P[2] - S[2]];
  if (Math.hypot(d1 * e2 - d2 * e1, d2 * e0 - d0 * e2, d0 * e1 - d1 * e0) < 1e-8 * b * c) return [];
  const cosA = q[0] * s[0] + q[1] * s[1] + q[2] * s[2];
  const cosB = p[0] * s[0] + p[1] * s[1] + p[2] * s[2];
  const cosG = p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const aSq = a * a;
  const bSq = b * b;
  const cSq = c * c;
  const q1 = (aSq - cSq) / bSq;
  const q2 = (aSq + cSq) / bSq;
  const A4 = (q1 - 1) ** 2 - 4 * (cSq / bSq) * cosA * cosA;
  const A3 = 4 * (q1 * (1 - q1) * cosB - (1 - q2) * cosA * cosG + 2 * (cSq / bSq) * cosA * cosA * cosB);
  const A2 = 2 * (q1 * q1 - 1 + 2 * q1 * q1 * cosB * cosB + 2 * ((bSq - cSq) / bSq) * cosA * cosA
    - 4 * q2 * cosA * cosB * cosG + 2 * ((bSq - aSq) / bSq) * cosG * cosG);
  const A1 = 4 * (-q1 * (1 + q1) * cosB + 2 * (aSq / bSq) * cosG * cosG * cosB - (1 - q2) * cosA * cosG);
  const A0 = (1 + q1) ** 2 - 4 * (aSq / bSq) * cosG * cosG;
  const out: Stand[] = [];
  const count = realRoots(A4, A3, A2, A1, A0);
  for (let k = 0; k < count; k++) {
    const v = roots[k];
    if (!(v > 0)) continue;
    const s1sq = bSq / (1 + v * v - 2 * v * cosB);
    if (!(s1sq > 0)) continue;
    const s1 = Math.sqrt(s1sq);
    const s3 = v * s1;
    const disc = s1sq * cosG * cosG - s1sq + cSq;
    if (disc < 0) continue;
    const sd = Math.sqrt(disc);
    for (let sign = 0; sign < 2; sign++) {
      const s2 = sign ? s1 * cosG - sd : s1 * cosG + sd;
      if (!(s2 > 0)) continue;
      if (Math.abs(s2 * s2 + s3 * s3 - 2 * s2 * s3 * cosA - aSq) > 1e-3 * aSq) continue;
      out.push(standAt(points, [
        [s1 * p[0], s1 * p[1], s1 * p[2]],
        [s2 * q[0], s2 * q[1], s2 * q[2]],
        [s3 * s[0], s3 * s[1], s3 * s[2]],
      ]));
    }
  }
  return out;
}

/** From the three points in the room and the same as the camera sees them. */
function standAt(P: Vec3[], Q: Vec3[]): Stand {
  const Pc: Vec3 = [(P[0][0] + P[1][0] + P[2][0]) / 3, (P[0][1] + P[1][1] + P[2][1]) / 3, (P[0][2] + P[1][2] + P[2][2]) / 3];
  const Qc: Vec3 = [(Q[0][0] + Q[1][0] + Q[2][0]) / 3, (Q[0][1] + Q[1][1] + Q[2][1]) / 3, (Q[0][2] + Q[1][2] + Q[2][2]) / 3];
  let [xx, xy, xz, yx, yy, yz, zx, zy, zz] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const px = P[i][0] - Pc[0];
    const py = P[i][1] - Pc[1];
    const pz = P[i][2] - Pc[2];
    const qx = Q[i][0] - Qc[0];
    const qy = Q[i][1] - Qc[1];
    const qz = Q[i][2] - Qc[2];
    xx += px * qx; xy += px * qy; xz += px * qz;
    yx += py * qx; yy += py * qy; yz += py * qz;
    zx += pz * qx; zy += pz * qy; zz += pz * qz;
  }
  N[0] = xx + yy + zz;
  N[1] = N[4] = yz - zy;
  N[2] = N[8] = zx - xz;
  N[3] = N[12] = xy - yx;
  N[5] = xx - yy - zz;
  N[6] = N[9] = xy + yx;
  N[7] = N[13] = zx + xz;
  N[10] = -xx + yy - zz;
  N[11] = N[14] = yz + zy;
  N[15] = -xx - yy + zz;
  const at = longestAxis();
  const w = V[at];
  const x = V[4 + at];
  const y = V[8 + at];
  const z = V[12 + at];
  const R: Mat3 = [
    1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y),
  ];
  return {
    R,
    C: [
      Pc[0] - (R[0] * Qc[0] + R[3] * Qc[1] + R[6] * Qc[2]),
      Pc[1] - (R[1] * Qc[0] + R[4] * Qc[1] + R[7] * Qc[2]),
      Pc[2] - (R[2] * Qc[0] + R[5] * Qc[1] + R[8] * Qc[2]),
    ],
  };
}

const N = new Float64Array(16);
const V = new Float64Array(16);

/** Jacobi's method for the axes of the 4 by 4 matrix in N, which end up in the columns of V. Gives the column of the largest value. */
function longestAxis(): number {
  V.fill(0);
  V[0] = V[5] = V[10] = V[15] = 1;
  for (let sweep = 0; sweep < 80; sweep++) {
    let off = 0;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 4; q++) off += N[p * 4 + q] * N[p * 4 + q];
    if (off < 1e-26) break;
    for (let p = 0; p < 3; p++) {
      for (let q = p + 1; q < 4; q++) {
        const apq = N[p * 4 + q];
        if (Math.abs(apq) < 1e-30) continue;
        const tau = (N[q * 5] - N[p * 5]) / (2 * apq);
        const t = (tau >= 0 ? 1 : -1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;
        for (let k = 0; k < 16; k += 4) {
          const x = N[k + p];
          const y = N[k + q];
          N[k + p] = c * x - s * y;
          N[k + q] = s * x + c * y;
        }
        for (let k = 0, i = p * 4, j = q * 4; k < 4; k++, i++, j++) {
          const x = N[i];
          const y = N[j];
          N[i] = c * x - s * y;
          N[j] = s * x + c * y;
        }
        for (let k = 0; k < 16; k += 4) {
          const x = V[k + p];
          const y = V[k + q];
          V[k + p] = c * x - s * y;
          V[k + q] = s * x + c * y;
        }
      }
    }
  }
  let best = 0;
  for (let k = 1; k < 4; k++) if (N[k * 5] > N[best * 5]) best = k;
  return best;
}

const roots = new Float64Array(4);
const [zr, zi] = [new Float64Array(4), new Float64Array(4)];
/** All four roots have settled when none moves further than this in a round. */
const SETTLED = 1e-14;

/** The real roots of a polynomial of the fourth degree, by Durand and Kerner's method. They end up in `roots`. */
function realRoots(a4: number, a3: number, a2: number, a1: number, a0: number): number {
  const largest = Math.max(Math.abs(a4), Math.abs(a3), Math.abs(a2), Math.abs(a1), Math.abs(a0));
  // Splat.js looks for the roots that are left. Three points hardly ever give this, and there are always more to try.
  if (!(largest > 0) || Math.abs(a4) < 1e-13 * largest) return 0;
  const c0 = a3 / a4;
  const c1 = a2 / a4;
  const c2 = a1 / a4;
  const c3 = a0 / a4;
  zr[0] = 1; zr[1] = -0.4; zr[2] = 0.3; zr[3] = -1.1;
  zi[0] = 0.9; zi[1] = 1.1; zi[2] = -1.2; zi[3] = -0.7;
  for (let round = 0; round < 80; round++) {
    let moving = false;
    for (let i = 0; i < 4; i++) {
      const x = zr[i];
      const y = zi[i];
      let pr = x + c0;
      let pi = y;
      let next = pr * x - pi * y + c1;
      pi = pr * y + pi * x;
      pr = next;
      next = pr * x - pi * y + c2;
      pi = pr * y + pi * x;
      pr = next;
      next = pr * x - pi * y + c3;
      pi = pr * y + pi * x;
      pr = next;
      let dr = 1;
      let di = 0;
      for (let j = 0; j < 4; j++) {
        if (j === i) continue;
        const ax = x - zr[j];
        const ay = y - zi[j];
        next = dr * ax - di * ay;
        di = dr * ay + di * ax;
        dr = next;
      }
      const den = dr * dr + di * di || 1e-30;
      const qr = (pr * dr + pi * di) / den;
      const qi = (pi * dr - pr * di) / den;
      zr[i] -= qr;
      zi[i] -= qi;
      // The slow and exact question only where it matters.
      if (!moving) moving = Math.abs(qr) >= SETTLED || Math.abs(qi) >= SETTLED || !(Math.hypot(qr, qi) < SETTLED);
    }
    if (!moving) break;
  }
  let count = 0;
  for (let i = 0; i < 4; i++) if (Math.abs(zi[i]) < 1e-6 * (1 + Math.abs(zr[i]))) roots[count++] = zr[i];
  return count;
}
