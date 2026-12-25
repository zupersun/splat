// The space around the object, divided into small cubes.

import type { Place } from './place';
import type { Shot, View } from './shot';
import type { Vec3 } from './vec';

export interface Grid {
  /** Lowest corner. */
  origin: Vec3;
  /** Size of a cube. */
  cell: number;
  /** Cubes a side. */
  side: number;
  /** 1 where the outlines allow the object to be. */
  allowed: Uint8Array;
}

/** This share of the pictures may have an outline that is wrong here. */
const WRONG_OUTLINES = 0.08;
/** With too few pictures for that share, one outline is left out if it alone removes more than all of them leave, and there are enough others. */
export const ENOUGH_OTHERS = 6;
/** Fewer pictures than this cannot rule a place in. */
const MIN_PICTURES = 3;

/** Leaves out every cube that lies beside the object in more than a few pictures, or under the table. */
export function carve(shots: Shot[], { centre, reach, up, floor }: Place, side: number): Grid {
  const cell = (2 * reach) / side;
  const origin = centre.map((v) => v - reach) as Vec3;
  const allowed = new Uint8Array(side ** 3);
  const mayMiss = Math.floor(shots.length * WRONG_OUTLINES);
  /** Which picture alone ruled a cube out, counted from 1. */
  const removedBy = new Uint8Array(side ** 3);
  const removed = new Uint32Array(shots.length + 1);
  let left = 0;
  let i = 0;
  for (let c = 0; c < side; c++) {
    const z = origin[2] + (c + 0.5) * cell;
    for (let b = 0; b < side; b++) {
      const y = origin[1] + (b + 0.5) * cell;
      for (let a = 0; a < side; a++, i++) {
        const x = origin[0] + (a + 0.5) * cell;
        if (floor !== null && up[0] * x + up[1] * y + up[2] * z < floor) continue;
        let missed = 0;
        let seen = 0;
        let last = 0;
        for (let j = 0; j < shots.length; j++) {
          const { camera: k, size, rgba, edge } = shots[j];
          const depth = k.R[6] * x + k.R[7] * y + k.R[8] * z + k.t[2];
          if (depth <= 0) continue;
          const u = (k.f * (k.R[0] * x + k.R[1] * y + k.R[2] * z + k.t[0])) / depth + k.cx;
          const v = (k.f * (k.R[3] * x + k.R[4] * y + k.R[5] * z + k.t[1])) / depth + k.cy;
          if (u < edge.left || v < edge.top || u >= edge.right || v >= edge.bottom) continue;
          seen++;
          const inside = u >= 0 && v >= 0 && u < size && v < size && rgba[(Math.floor(v) * size + Math.floor(u)) * 4 + 3] >= 64;
          if (inside) continue;
          last = j + 1;
          if (++missed > Math.max(1, mayMiss)) break;
        }
        if (seen < MIN_PICTURES) continue;
        if (missed <= mayMiss) left += allowed[i] = 1;
        else if (missed === 1) removed[(removedBy[i] = last)]++;
      }
    }
  }
  const worst = removed.indexOf(Math.max(...removed));
  if (shots.length > ENOUGH_OTHERS && removed[worst] > left) removedBy.forEach((by, q) => by === worst && (allowed[q] = 1));
  return { origin, cell, side, allowed };
}

/** Squared distance where there is nothing to measure to. */
const NONE = 1e9;

/** Distance in pixels to the edge of the outline: above zero beside the object, below zero on it. */
export function distanceToOutline({ outline, size }: Pick<View, 'outline' | 'size'>): Float32Array {
  const beside = squaredDistance(outline, size, (v) => v > 127);
  const within = squaredDistance(outline, size, (v) => v <= 127);
  return beside.map((v, i) => (outline[i] > 127 ? 0.5 - Math.sqrt(within[i]) : Math.sqrt(v) - 0.5));
}

/** To the nearest pixel that passes. Along the rows first, then along the columns by Felzenszwalb and Huttenlocher's method. */
function squaredDistance(outline: Uint8Array, size: number, passes: (value: number) => boolean): Float32Array {
  const distance = new Float32Array(size * size);
  const on = Uint8Array.from({ length: 256 }, (_, value) => +passes(value));
  for (let start = 0; start < distance.length; start += size) alongRow(outline, on, start, size, distance);
  const lists = { line: new Float64Array(size), lowest: new Int32Array(size), from: new Float64Array(size + 1) };
  for (let x = 0; x < size; x++) alongColumn(distance, x, size, lists);
  return distance;
}

function alongRow(outline: Uint8Array, on: Uint8Array, start: number, size: number, out: Float32Array): void {
  let last = -Infinity;
  for (let i = 0; i < size; i++) {
    if (on[outline[start + i]]) last = i;
    out[start + i] = Math.min(NONE, (i - last) * (i - last));
  }
  last = Infinity;
  for (let i = size - 1; i >= 0; i--) {
    if (on[outline[start + i]]) last = i;
    out[start + i] = Math.min(out[start + i], (last - i) * (last - i));
  }
}

/** Every pixel is the lowest point of a parabola. `lowest` collects those that make up the lower edge of all of them, and `from` where each takes over. */
function alongColumn(distance: Float32Array, x: number, size: number, { line, lowest, from }: { line: Float64Array; lowest: Int32Array; from: Float64Array }): void {
  for (let i = 0; i < size; i++) line[i] = distance[x + i * size];
  let k = 0;
  lowest[0] = 0;
  from[0] = -Infinity;
  from[1] = Infinity;
  for (let q = 1; q < size; q++) {
    const high = line[q] + q * q;
    let p = lowest[k];
    let meets = (high - line[p] - p * p) / (2 * (q - p));
    while (k > 0 && meets <= from[k]) {
      p = lowest[--k];
      meets = (high - line[p] - p * p) / (2 * (q - p));
    }
    from[++k] = meets;
    lowest[k] = q;
    from[k + 1] = Infinity;
  }
  k = 0;
  for (let i = 0; i < size; i++) {
    while (from[k + 1] < i) k++;
    const p = lowest[k];
    distance[x + i * size] = (i - p) * (i - p) + line[p];
  }
}
