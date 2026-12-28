// Makes a closed mesh of points on a surface. Each point says how far everything
// near it is in front of it or behind it. Where that changes sign is the surface
// ("surface nets": one corner in every cube that it passes through).

import type { Skin } from './readTiles';

export interface Mesh {
  /** x, y, z of every corner. */
  at: Float32Array;
  /** Four corners for every face, anticlockwise from outside. */
  quads: Uint32Array;
}

/** The side of a cube, in steps between the points. */
const CELL = 2.5;
/** Points count up to this far away, in cubes, and with half their weight at about half of it. */
const REACH = 1.8;
const SPREAD = 0.75;
/** Further from the points than this, in cubes, a change of sign means nothing. */
const CLOSE = 1.4;

export function meshOf({ count, at, facing, apart, step }: Skin): Mesh {
  const cell = step * CELL;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count * 3; i++) {
    const k = i % 3;
    if (at[i] < low[k]) low[k] = at[i];
    if (at[i] > high[k]) high[k] = at[i];
  }
  const from = low.map((v) => v - 3 * cell);
  const size = high.map((v, k) => Math.ceil((v - from[k]) / cell) + 4);
  const [wide, tall, deep] = size;
  const layer = wide * tall;
  const sum = new Float32Array(layer * deep);
  const weight = new Float32Array(layer * deep);
  const reach = Math.ceil(REACH);
  const fall = 1 / (2 * SPREAD * SPREAD);
  for (let i = 0; i < count; i++) {
    const x = (at[i * 3] - from[0]) / cell;
    const y = (at[i * 3 + 1] - from[1]) / cell;
    const z = (at[i * 3 + 2] - from[2]) / cell;
    const nx = facing[i * 3];
    const ny = facing[i * 3 + 1];
    const nz = facing[i * 3 + 2];
    // Many small ones together count as much as a large one in their place.
    const worth = (apart[i] / step) ** 2;
    const a0 = Math.round(x);
    const b0 = Math.round(y);
    const c0 = Math.round(z);
    for (let c = c0 - reach; c <= c0 + reach; c++) {
      for (let b = b0 - reach; b <= b0 + reach; b++) {
        for (let a = a0 - reach; a <= a0 + reach; a++) {
          const dx = a - x;
          const dy = b - y;
          const dz = c - z;
          const away = dx * dx + dy * dy + dz * dz;
          if (away > REACH * REACH) continue;
          const w = worth * Math.exp(-away * fall);
          const j = c * layer + b * wide + a;
          sum[j] += w * (nx * dx + ny * dy + nz * dz);
          weight[j] += w;
        }
      }
    }
  }
  for (let j = 0; j < sum.length; j++) sum[j] = weight[j] > 0 ? sum[j] / weight[j] : NaN;
  const isCrossed = (p: number, q: number) => sum[p] < 0 !== sum[q] < 0 && Math.abs(sum[p]) < CLOSE && Math.abs(sum[q]) < CLOSE;

  const corner = new Int32Array(sum.length).fill(-1);
  const corners: number[] = [];
  const steps = [1, wide, layer];
  /** The corner in the cube that starts at `j`: the middle of where the surface crosses its edges. */
  const cornerIn = (j: number): number => {
    if (corner[j] >= 0) return corner[j];
    const spot = [0, 0, 0];
    let crossings = 0;
    for (let k = 0; k < 3; k++) {
      const [u, v] = [(k + 1) % 3, (k + 2) % 3];
      for (let e = 0; e < 4; e++) {
        const p = j + (e & 1) * steps[u] + (e >> 1) * steps[v];
        const q = p + steps[k];
        if (!isCrossed(p, q)) continue;
        spot[k] += sum[p] / (sum[p] - sum[q]);
        spot[u] += e & 1;
        spot[v] += e >> 1;
        crossings++;
      }
    }
    const start = [j % wide, Math.floor(j / wide) % tall, Math.floor(j / layer)];
    for (let k = 0; k < 3; k++) corners.push(from[k] + (start[k] + spot[k] / crossings) * cell);
    return (corner[j] = corners.length / 3 - 1);
  };
  const quads: number[] = [];
  for (let j = layer; j < sum.length - layer; j++) {
    for (let k = 0; k < 3; k++) {
      if (!isCrossed(j, j + steps[k])) continue;
      const u = steps[(k + 1) % 3];
      const v = steps[(k + 2) % 3];
      const four = [cornerIn(j - u - v), cornerIn(j - v), cornerIn(j), cornerIn(j - u)];
      if (sum[j] >= 0) four.reverse();
      quads.push(...four);
    }
  }
  return { at: Float32Array.from(corners), quads: Uint32Array.from(quads) };
}
