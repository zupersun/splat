// Irons the dents out of the finished surface. Plain and shiny areas give a
// wrong depth that cuts in, up to a few percent of the object's size. So every
// part of the surface moves to where its surroundings say it should be, and to
// where the pictures that see it from the side show the object to end. Edges stay,
// because only surroundings that face about the same way have a say.

import { disagreement } from './agree';
import type { Grid } from '../grid';
import type { View } from '../shot';
import { pointsOn } from './surface';
import { positionOf } from '../vec';

/** Surroundings are looked at this many cubes far, and count less further out. */
const REACH = 6;
const FADE = 18;
/** Facings further apart than this cosine, 45 degrees, belong to different sides of an edge. */
const SAME_SIDE = Math.SQRT1_2;
const FACING_ROUNDS = 4;
const PLACE_ROUNDS = 4;
/** How much a point counts without any clear depth, and how much of its own facing it keeps. */
const UNSURE = 0.05;
const OWN = 0.3;
/** How firmly a point is held to where it was measured, compared to its surroundings. */
const HOLD = 0.05;
/** An outline shows where a point is when the point is seen this much from the side: the cosine to the line of sight. */
const FROM_SIDE = 0.2;
/** The point must lie this close to the outline, in pixels, inside and outside of it. */
const WITHIN = 4;
const BEYOND = 1.5;
/** The outline must run along the surface there, by this cosine. */
const ALONG = 0.8;
/** No other part of the object may stick out further, looked for this many pixels ahead. */
const AHEAD = 4;
/** What the outlines are worth, in fully sure depths, and how many must have a say for that. */
const OUTLINES = 2;
const ENOUGH = 3;
/** Going towards the outlines may cost this share more disagreement between the pictures. */
const TOLERATED = 0.05;
/** The new distances reach this many cubes from the surface, and take after points this near most. */
const BAND = 3;
const NEAR = 1.5;
/** With less than this left of the facings around a cube, something thin has two sides there. */
const ONE_SIDED = 0.6;

/** All places are counted in cubes, from the middle of the first one. */
interface Sheet {
  count: number;
  at: Float32Array;
  facing: Float32Array;
  /** Whom each point listens to: `near` from `start[i]` to `start[i + 1]`, and how much. */
  start: Int32Array;
  near: Int32Array;
  worth: Float32Array;
}

/**
 * Gives new distances for the cubes along the surface. `sure` says how clearly the
 * pictures measured each cube, `edges` how far every pixel is from its outline, and
 * `inCube` how much the distance changes from one cube to the next.
 */
export function iron(distance: Float32Array, sure: Float32Array, views: View[], edges: Float32Array[], grid: Grid, inCube: number): Float32Array {
  const { side } = grid;
  const { count, at, facing } = pointsOn({ grid: { ...grid, origin: [-0.5, -0.5, -0.5], cell: 1 }, distance }, 1);
  const cubes = Int32Array.from({ length: count }, (_, i) => (Math.floor(at[i * 3 + 2]) * side + Math.floor(at[i * 3 + 1])) * side + Math.floor(at[i * 3]));
  const trust = Float32Array.from(cubes, (q) => UNSURE + sure[q]);
  const sheet: Sheet = { count, at, facing, ...surroundings(cubes, facing, distance.length, side) };
  sheet.facing = evenFacings(sheet, trust);
  const alone = evenPlaces(sheet, trust);
  const target = byOutlines(sheet, trust, views, edges, grid);
  const pulled = evenPlaces({ ...sheet, at: target }, trust);
  const towards = (share: number) => pulled.map((v, i) => alone[i] + share * (v - alone[i]));
  sheet.at = towards(shareOf((share) => disagreement({ ...sheet, at: towards(share) }, views, grid)));
  return distancesTo(sheet, distance, side, inCube);
}

/**
 * How far to go towards the outlines: as far as the pictures still agree about the
 * print. Outlines are half a pixel too wide or so. On a carton with print, which is
 * measured well, that alone made it fat and the print blurred. Plain, shiny things have
 * no print to disagree about, and need the outlines most.
 */
function shareOf(costOf: (share: number) => number): number {
  // A curve through three measurements tells the rest.
  const [none, half, full] = [costOf(0), costOf(0.5), costOf(1)];
  const cost = (share: number) => none + share * (4 * half - 3 * none - full) + share * share * 2 * (none - 2 * half + full);
  const shares = Array.from({ length: 21 }, (_, i) => i / 20);
  const least = Math.min(...shares.map(cost));
  return shares.findLast((share) => cost(share) <= least * (1 + TOLERATED)) ?? 0;
}

// The functions below go through millions of pairs. They make and take apart no lists in there, because Safari is slow at that.

function surroundings(cubes: Int32Array, facing: Float32Array, length: number, side: number): Pick<Sheet, 'start' | 'near' | 'worth'> {
  const pointIn = new Int32Array(length).fill(-1);
  cubes.forEach((q, i) => { pointIn[q] = i; });
  const steps: number[] = [];
  const fades: number[] = [];
  for (let c = -REACH; c <= REACH; c++) {
    for (let b = -REACH; b <= REACH; b++) {
      for (let a = -REACH; a <= REACH; a++) {
        const away = a * a + b * b + c * c;
        if (!away || away > REACH * REACH) continue;
        steps.push((c * side + b) * side + a);
        fades.push(Math.exp(-away / FADE));
      }
    }
  }
  const start = new Int32Array(cubes.length + 1);
  let near = new Int32Array(cubes.length * 160);
  let worth = new Float32Array(near.length);
  let n = 0;
  for (let i = 0; i < cubes.length; i++) {
    if (n + steps.length > near.length) {
      const [wasNear, wasWorth] = [near, worth];
      near = new Int32Array(near.length * 1.5 + steps.length);
      worth = new Float32Array(near.length);
      near.set(wasNear);
      worth.set(wasWorth);
    }
    for (let k = 0; k < steps.length; k++) {
      const q = cubes[i] + steps[k];
      if (q < 0 || q >= length) continue;
      const j = pointIn[q];
      // The other side of something thin has no say.
      if (j < 0 || facing[i * 3] * facing[j * 3] + facing[i * 3 + 1] * facing[j * 3 + 1] + facing[i * 3 + 2] * facing[j * 3 + 2] < 0) continue;
      near[n] = j;
      worth[n++] = fades[k];
    }
    start[i + 1] = n;
  }
  return { start, near, worth };
}

/** How far two facings count as the same side, from their cosine. */
const alike = (cosine: number) => (cosine > SAME_SIDE ? ((cosine - SAME_SIDE) / (1 - SAME_SIDE)) ** 2 : 0);

/** Every point faces as those around it that face about the same way. */
function evenFacings({ count, facing, start, near, worth }: Sheet, trust: Float32Array): Float32Array {
  let now = facing;
  for (let round = 0; round < FACING_ROUNDS; round++) {
    const next = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = now[i * 3];
      const y = now[i * 3 + 1];
      const z = now[i * 3 + 2];
      let sx = x * OWN * trust[i];
      let sy = y * OWN * trust[i];
      let sz = z * OWN * trust[i];
      for (let k = start[i]; k < start[i + 1]; k++) {
        const j = near[k];
        const fx = now[j * 3];
        const fy = now[j * 3 + 1];
        const fz = now[j * 3 + 2];
        const w = worth[k] * trust[j] * alike(x * fx + y * fy + z * fz);
        sx += w * fx;
        sy += w * fy;
        sz += w * fz;
      }
      const long = Math.sqrt(sx * sx + sy * sy + sz * sz);
      next[i * 3] = sx / long;
      next[i * 3 + 1] = sy / long;
      next[i * 3 + 2] = sz / long;
    }
    now = next;
  }
  return now;
}

/**
 * Depth on shiny things is too deep nearly everywhere, because a highlight on
 * something round seems to lie behind it. An outline does not have that mistake. So a
 * point seen from the side is moved towards the outline, and trusted more. Changes
 * `trust`, and returns the new places.
 */
function byOutlines({ count, at, facing }: Sheet, trust: Float32Array, views: View[], edges: Float32Array[], { origin, cell }: Grid): Float32Array {
  const asked = new Float32Array(count);
  const votes = new Uint8Array(count);
  const us = new Float32Array(count);
  const vs = new Float32Array(count);
  const depths = new Float32Array(count);
  views.forEach(({ camera, size }, s) => {
    const { R, t, f, cx, cy } = camera;
    const edge = edges[s];
    const [fromX, fromY, fromZ] = positionOf(camera);
    // Where the object is in this picture, in squares of two pixels.
    const wide = Math.ceil(size / 2);
    const covered = new Uint8Array(wide * wide);
    const isIn = (u: number, v: number) => u >= 2 && v >= 2 && u < size - 3 && v < size - 3;
    for (let i = 0; i < count; i++) {
      const x = origin[0] + (at[i * 3] + 0.5) * cell;
      const y = origin[1] + (at[i * 3 + 1] + 0.5) * cell;
      const z = origin[2] + (at[i * 3 + 2] + 0.5) * cell;
      const d = R[6] * x + R[7] * y + R[8] * z + t[2];
      depths[i] = d;
      us[i] = d > cell ? (f * (R[0] * x + R[1] * y + R[2] * z + t[0])) / d + cx : -1; // Level with the camera or behind it.
      vs[i] = d > cell ? (f * (R[3] * x + R[4] * y + R[5] * z + t[1])) / d + cy : -1;
      if (isIn(us[i], vs[i])) covered[(vs[i] >> 1) * wide + (us[i] >> 1)] = 1;
    }
    for (let i = 0; i < count; i++) {
      const u = us[i];
      const v = vs[i];
      if (!isIn(u, v)) continue;
      const q = (v | 0) * size + (u | 0);
      if (edge[q] < -WITHIN - 1 || edge[q] > BEYOND + 1) continue;
      const nx = facing[i * 3];
      const ny = facing[i * 3 + 1];
      const nz = facing[i * 3 + 2];
      const dx = fromX - origin[0] - (at[i * 3] + 0.5) * cell;
      const dy = fromY - origin[1] - (at[i * 3 + 1] + 0.5) * cell;
      const dz = fromZ - origin[2] - (at[i * 3 + 2] + 0.5) * cell;
      if (Math.abs(nx * dx + ny * dy + nz * dz) > FROM_SIDE * Math.sqrt(dx * dx + dy * dy + dz * dz)) continue;
      // The way it faces in the picture, and the way out of the outline.
      let a = R[0] * nx + R[1] * ny + R[2] * nz;
      let b = R[3] * nx + R[4] * ny + R[5] * nz;
      const long = Math.sqrt(a * a + b * b);
      a /= long;
      b /= long;
      const ga = edge[q + 1] - edge[q - 1];
      const gb = edge[q + size] - edge[q - size];
      if (!(ga * a + gb * b > ALONG * Math.sqrt(ga * ga + gb * gb))) continue;
      const u2 = u + a * AHEAD;
      const v2 = v + b * AHEAD;
      if (isIn(u2, v2) && covered[(v2 >> 1) * wide + (u2 >> 1)]) continue;
      const away = between(edge, size, u - 0.5, v - 0.5);
      if (away < -WITHIN || away > BEYOND) continue;
      asked[i] -= (away * depths[i]) / f / cell;
      votes[i]++;
    }
  });
  const out = at.slice();
  for (let i = 0; i < count; i++) {
    if (!votes[i]) continue;
    const say = Math.min(1, votes[i] / ENOUGH) * OUTLINES;
    const move = ((asked[i] / votes[i]) * say) / (say + trust[i]);
    for (let k = 0; k < 3; k++) out[i * 3 + k] += move * facing[i * 3 + k];
    trust[i] += say;
  }
  return out;
}

function between(values: Float32Array, size: number, u: number, v: number): number {
  const a = Math.floor(u);
  const b = Math.floor(v);
  const fx = u - a;
  const fy = v - b;
  const i = b * size + a;
  return (values[i] * (1 - fx) + values[i + 1] * fx) * (1 - fy) + (values[i + size] * (1 - fx) + values[i + size + 1] * fx) * fy;
}

/**
 * Moves every point along its facing onto the surface that its surroundings
 * suggest. Between two points of a ball or a tube, the middle of their facings is
 * square to the line from one to the other. So nothing round gets smaller by this.
 */
function evenPlaces({ count, at, facing, start, near, worth }: Sheet, trust: Float32Array): Float32Array {
  // The facings stay the same from here on, and so does what everyone is worth to the others.
  const weight = new Float32Array(start[count]);
  const total = new Float32Array(count).fill(1e-6);
  for (let i = 0; i < count; i++) {
    for (let k = start[i]; k < start[i + 1]; k++) {
      const j = near[k];
      weight[k] = worth[k] * trust[j] * alike(facing[i * 3] * facing[j * 3] + facing[i * 3 + 1] * facing[j * 3 + 1] + facing[i * 3 + 2] * facing[j * 3 + 2]);
      total[i] += weight[k];
    }
  }
  let now = at;
  for (let round = 0; round < PLACE_ROUNDS; round++) {
    const next = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = facing[i * 3];
      const y = facing[i * 3 + 1];
      const z = facing[i * 3 + 2];
      const px = now[i * 3];
      const py = now[i * 3 + 1];
      const pz = now[i * 3 + 2];
      let sum = 0;
      for (let k = start[i]; k < start[i + 1]; k++) {
        if (!weight[k]) continue;
        const j = near[k] * 3;
        sum += weight[k] * ((x + facing[j]) * (now[j] - px) + (y + facing[j + 1]) * (now[j + 1] - py) + (z + facing[j + 2]) * (now[j + 2] - pz));
      }
      const back = (at[i * 3] - px) * x + (at[i * 3 + 1] - py) * y + (at[i * 3 + 2] - pz) * z;
      const hold = HOLD * trust[i];
      const move = (sum / 2 / total[i] + hold * back) / (1 + hold);
      next[i * 3] = px + move * x;
      next[i * 3 + 1] = py + move * y;
      next[i * 3 + 2] = pz + move * z;
    }
    now = next;
  }
  return now;
}

/** What the points say about the cubes around them. The others keep their distance, and so do those between the two sides of something thin. */
function distancesTo({ count, at, facing }: Sheet, distance: Float32Array, side: number, inCube: number): Float32Array {
  const total = new Float32Array(distance.length);
  const sum = new Float32Array(distance.length);
  const facings = new Float32Array(distance.length * 3);
  for (let i = 0; i < count; i++) {
    const x = at[i * 3];
    const y = at[i * 3 + 1];
    const z = at[i * 3 + 2];
    const fx = facing[i * 3];
    const fy = facing[i * 3 + 1];
    const fz = facing[i * 3 + 2];
    for (let c = Math.max(0, Math.ceil(z - BAND)); c <= Math.min(side - 1, z + BAND); c++) {
      for (let b = Math.max(0, Math.ceil(y - BAND)); b <= Math.min(side - 1, y + BAND); b++) {
        for (let a = Math.max(0, Math.ceil(x - BAND)); a <= Math.min(side - 1, x + BAND); a++) {
          const dx = a - x;
          const dy = b - y;
          const dz = c - z;
          const away = dx * dx + dy * dy + dz * dz;
          if (away > BAND * BAND) continue;
          const w = Math.exp(-away / NEAR);
          const q = (c * side + b) * side + a;
          total[q] += w;
          sum[q] += w * (fx * dx + fy * dy + fz * dz);
          facings[q * 3] += w * fx;
          facings[q * 3 + 1] += w * fy;
          facings[q * 3 + 2] += w * fz;
        }
      }
    }
  }
  const out = distance.slice();
  for (let q = 0; q < out.length; q++) {
    if (total[q] < 1e-4) continue;
    const x = facings[q * 3];
    const y = facings[q * 3 + 1];
    const z = facings[q * 3 + 2];
    if (x * x + y * y + z * z < (ONE_SIDED * total[q]) ** 2) continue;
    out[q] = Math.max(-1, Math.min(1, (sum[q] / total[q]) * inCube));
  }
  return out;
}
