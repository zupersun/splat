// Evens out which way the points of the surface face. A mistake of a few degrees cannot be
// seen in the shape, but light that glides over it shows it as a dent. Edges stay, because a
// point only takes after others that face about the same way.

import type { Grid } from '../grid';
import type { Points } from '../surface/surface';

/** Surroundings are looked at this many cubes of the grid far, and count less further out. */
const REACH = 4;
const FADE = 9;
/** Facings further apart than this cosine, 30 degrees, belong to different sides of an edge. */
const SAME_SIDE = 0.866;
const ROUNDS = 4;
/** A point takes after the cubes within so many cubes of it, by its exact place. Any jump from one cube to the next would show in a reflection. */
const BLEND = 2;

/** Gives new facings for the points. */
export function evenFacings({ side, cell, origin }: Pick<Grid, 'side' | 'cell' | 'origin'>, { count, at, facing }: Points): Float32Array {
  // One for every cube is enough to know the surroundings.
  const numbers = new Int32Array(side ** 3).fill(-1);
  const cubes: number[] = [];
  const cubeOf = new Int32Array(count);
  /** Where the points of each cube lie, all added up, and how many they are. */
  const places: number[] = [];
  const held: number[] = [];
  const sums: number[] = [];
  for (let i = 0; i < count; i++) {
    const name = (Math.floor((at[i * 3 + 2] - origin[2]) / cell - 0.5) * side + Math.floor((at[i * 3 + 1] - origin[1]) / cell - 0.5)) * side + Math.floor((at[i * 3] - origin[0]) / cell - 0.5);
    if (numbers[name] < 0) {
      numbers[name] = cubes.push(name) - 1;
      sums.push(0, 0, 0);
      places.push(0, 0, 0);
      held.push(0);
    }
    const c = numbers[name];
    cubeOf[i] = c;
    sums[c * 3] += facing[i * 3];
    sums[c * 3 + 1] += facing[i * 3 + 1];
    sums[c * 3 + 2] += facing[i * 3 + 2];
    for (let k = 0; k < 3; k++) places[c * 3 + k] += at[i * 3 + k];
    held[c]++;
  }
  const middle = Float32Array.from(places, (v, n) => v / held[Math.floor(n / 3)]);
  const steps: { by: number; fade: number }[] = [];
  for (let c = -REACH; c <= REACH; c++) {
    for (let b = -REACH; b <= REACH; b++) {
      for (let a = -REACH; a <= REACH; a++) {
        const away = a * a + b * b + c * c;
        if (away <= REACH * REACH) steps.push({ by: (c * side + b) * side + a, fade: Math.exp(-away / FADE) });
      }
    }
  }
  const start = new Int32Array(cubes.length + 1);
  const near: number[] = [];
  const worth: number[] = [];
  for (let c = 0; c < cubes.length; c++) {
    for (const { by, fade } of steps) {
      const n = numbers[cubes[c] + by] ?? -1;
      if (n < 0) continue;
      near.push(n);
      worth.push(fade);
    }
    start[c + 1] = near.length;
  }
  let now = Float32Array.from(sums);
  for (let c = 0; c < cubes.length; c++) toLength(now, c);
  /** Writes the mean of what is around cube `c` and faces about as that does. */
  const around = (c: number, out: Float32Array) => {
    const x = now[c * 3];
    const y = now[c * 3 + 1];
    const z = now[c * 3 + 2];
    let sx = x * 0.01;
    let sy = y * 0.01;
    let sz = z * 0.01;
    for (let k = start[c]; k < start[c + 1]; k++) {
      const j = near[k] * 3;
      const cosine = x * now[j] + y * now[j + 1] + z * now[j + 2];
      if (cosine <= SAME_SIDE) continue;
      const w = worth[k] * ((cosine - SAME_SIDE) / (1 - SAME_SIDE)) ** 2;
      sx += w * now[j];
      sy += w * now[j + 1];
      sz += w * now[j + 2];
    }
    out[c * 3] = sx;
    out[c * 3 + 1] = sy;
    out[c * 3 + 2] = sz;
    toLength(out, c);
  };
  for (let round = 0; round < ROUNDS; round++) {
    const next = new Float32Array(now.length);
    for (let c = 0; c < cubes.length; c++) around(c, next);
    now = next;
  }
  // The cubes that can be close enough to any point of a cube.
  const beside: number[] = [];
  for (let c = -BLEND; c <= BLEND; c++) for (let b = -BLEND; b <= BLEND; b++) for (let a = -BLEND; a <= BLEND; a++) beside.push((c * side + b) * side + a);
  const from = new Int32Array(cubes.length + 1);
  const next: number[] = [];
  for (let c = 0; c < cubes.length; c++) {
    for (const by of beside) {
      const n = numbers[cubes[c] + by] ?? -1;
      if (n >= 0) next.push(n);
    }
    from[c + 1] = next.length;
  }
  return blend({ count, at, facing }, cubeOf, from, Int32Array.from(next), middle, now, (BLEND * cell) ** 2);
}

/** By itself, because Safari is slow to speed up a loop in the middle of a long function that runs once. */
function blend({ count, at, facing }: Points, cubeOf: Int32Array, from: Int32Array, next: Int32Array, middle: Float32Array, now: Float32Array, far: number): Float32Array {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const c = cubeOf[i];
    const x = facing[i * 3];
    const y = facing[i * 3 + 1];
    const z = facing[i * 3 + 2];
    let sx = x * 1e-4;
    let sy = y * 1e-4;
    let sz = z * 1e-4;
    for (let k = from[c]; k < from[c + 1]; k++) {
      const j = next[k] * 3;
      const away = 1 - ((at[i * 3] - middle[j]) ** 2 + (at[i * 3 + 1] - middle[j + 1]) ** 2 + (at[i * 3 + 2] - middle[j + 2]) ** 2) / far;
      if (away <= 0) continue;
      const cosine = x * now[j] + y * now[j + 1] + z * now[j + 2];
      if (cosine <= SAME_SIDE) continue;
      // Which side of an edge it is on is all that the point's own facing decides. Beyond that it would bring its mistake back in.
      const w = away * away * Math.min(1, ((cosine - SAME_SIDE) / (1 - SAME_SIDE)) * 2);
      sx += w * now[j];
      sy += w * now[j + 1];
      sz += w * now[j + 2];
    }
    out[i * 3] = sx;
    out[i * 3 + 1] = sy;
    out[i * 3 + 2] = sz;
    toLength(out, i);
  }
  return out;
}

function toLength(all: Float32Array, i: number): void {
  const long = Math.hypot(all[i * 3], all[i * 3 + 1], all[i * 3 + 2]) || 1;
  for (let k = 0; k < 3; k++) all[i * 3 + k] /= long;
}
