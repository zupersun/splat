// Tells how well a surface fits the pictures by what is printed on it. On the
// right surface, all pictures show the same print at the same place. On one that
// lies too far out or in, the print is shifted from picture to picture.

import type { Grid } from '../grid';
import type { View } from '../shot';
import { positionOf } from '../vec';

/** One point in so many is enough. */
const EVERY = 12;
/** What is compared: this many spots around a point, by turns this many cubes away and twice as many. */
const SPOTS = 8;
const AWAY = 1.5;
/** Pictures that see a point more slanted than this cosine are left out. */
const SLANTED = 0.4;
/** A point this many cubes behind the front one is hidden. */
const BEHIND = 4;
/** Added before taking logarithms, for all three colours together, so that noise in the dark does not count. */
const DARK = 30;
/** Fewer pictures than this cannot disagree. */
const FEWEST = 3;
/** Pixels to stay away from the rim of a picture. */
const RIM = 5;

/** Points on a surface, counted in cubes from the middle of the first one, and which way they face. */
export interface Surface {
  count: number;
  at: Float32Array;
  facing: Float32Array;
}

/**
 * How much the pictures disagree about the pattern around the points, as a share of
 * all pattern there: 0 when all show the same. Brightness does not count, only how it
 * changes from spot to spot. On plain things it is mostly noise, and hardly depends on
 * where the surface lies.
 */
export function disagreement(surface: Surface, views: View[], grid: Grid): number {
  const { differ, all } = patternOn(surface, frontsOf(surface, views, grid), views, grid, EVERY);
  return all ? differ / all : 0;
}

/** What the pictures show around some points. */
export interface Pattern {
  /** The squares of all pattern, in logarithms of brightness, and of what differs from picture to picture. */
  all: number;
  differ: number;
  /** How many comparisons that is. */
  count: number;
}

/** Looks at one point in `every`. What `fronts` hides from a picture is not looked for there. */
export function patternOn(surface: Surface, fronts: Float32Array[], views: View[], grid: Grid, every: number): Pattern {
  const { count, at, facing } = surface;
  const { origin, cell } = grid;
  const cameras = views.map(({ camera }) => positionOf(camera));
  const log = Float32Array.from({ length: 766 }, (_, v) => Math.log(DARK + v));
  // The spots, as steps along the surface.
  const right = Array.from({ length: SPOTS }, (_, k) => Math.cos((k / SPOTS) * 2 * Math.PI) * (k % 2 ? 2 : 1) * AWAY * cell);
  const up = Array.from({ length: SPOTS }, (_, k) => Math.sin((k / SPOTS) * 2 * Math.PI) * (k % 2 ? 2 : 1) * AWAY * cell);
  const pattern = new Float64Array(SPOTS);
  const sum = new Float64Array(SPOTS);
  let differ = 0;
  let all = 0;
  let compared = 0;
  // Goes through hundreds of thousands of spots, so it makes no lists.
  for (let i = 0; i < count; i += every) {
    const nx = facing[i * 3];
    const ny = facing[i * 3 + 1];
    const nz = facing[i * 3 + 2];
    const px = origin[0] + (at[i * 3] + 0.5) * cell;
    const py = origin[1] + (at[i * 3 + 1] + 0.5) * cell;
    const pz = origin[2] + (at[i * 3 + 2] + 0.5) * cell;
    // Two directions along the surface, square to each other.
    const level = Math.abs(nx) < 0.6;
    let ax = level ? 0 : -nz;
    let ay = level ? nz : 0;
    let az = level ? -ny : nx;
    const long = Math.sqrt(ax * ax + ay * ay + az * az);
    ax /= long;
    ay /= long;
    az /= long;
    const bx = ny * az - nz * ay;
    const by = nz * ax - nx * az;
    const bz = nx * ay - ny * ax;
    sum.fill(0);
    let seen = 0;
    let squares = 0;
    for (let s = 0; s < views.length; s++) {
      const dx = cameras[s][0] - px;
      const dy = cameras[s][1] - py;
      const dz = cameras[s][2] - pz;
      if (dx * nx + dy * ny + dz * nz < SLANTED * Math.sqrt(dx * dx + dy * dy + dz * dz)) continue;
      const { camera, size, rgb, outline } = views[s];
      const { R, t, f, cx, cy } = camera;
      const depth = R[6] * px + R[7] * py + R[8] * pz + t[2];
      const u0 = (f * (R[0] * px + R[1] * py + R[2] * pz + t[0])) / depth + cx;
      const v0 = (f * (R[3] * px + R[4] * py + R[5] * pz + t[1])) / depth + cy;
      if (!(u0 >= RIM && v0 >= RIM && u0 < size - RIM - 1 && v0 < size - RIM - 1)) continue;
      if (depth > fronts[s][(v0 >> 1) * Math.ceil(size / 2) + (u0 >> 1)] + BEHIND * cell) continue;
      let mean = 0;
      let k = 0;
      for (; k < SPOTS; k++) {
        const x = px + right[k] * ax + up[k] * bx;
        const y = py + right[k] * ay + up[k] * by;
        const z = pz + right[k] * az + up[k] * bz;
        const d = R[6] * x + R[7] * y + R[8] * z + t[2];
        const u = (f * (R[0] * x + R[1] * y + R[2] * z + t[0])) / d + cx - 0.5;
        const v = (f * (R[3] * x + R[4] * y + R[5] * z + t[1])) / d + cy - 0.5;
        if (!(u >= 0 && v >= 0 && u < size - 1 && v < size - 1)) break;
        const a = u | 0;
        const b = v | 0;
        const q = b * size + a;
        if (outline[q] < 128) break;
        const fx = u - a;
        const fy = v - b;
        const above = greyAt(rgb, q) * (1 - fx) + greyAt(rgb, q + 1) * fx;
        const below = greyAt(rgb, q + size) * (1 - fx) + greyAt(rgb, q + size + 1) * fx;
        pattern[k] = log[Math.round(above * (1 - fy) + below * fy)];
        mean += pattern[k] / SPOTS;
      }
      if (k < SPOTS) continue;
      seen++;
      for (k = 0; k < SPOTS; k++) {
        const value = pattern[k] - mean;
        sum[k] += value;
        squares += value * value;
      }
    }
    if (seen < FEWEST) continue;
    let common = 0;
    for (let k = 0; k < SPOTS; k++) common += (sum[k] * sum[k]) / seen;
    // Few pictures always lie close to their own average. This makes up for it.
    differ += ((squares - common) * seen) / (seen - 1);
    all += squares;
    compared += (seen - 1) * SPOTS;
  }
  return { all, differ, count: compared };
}

const greyAt = (rgb: Uint8ClampedArray, q: number) => rgb[q * 3] + rgb[q * 3 + 1] + rgb[q * 3 + 2];

/** For every picture, how far away the front of a surface is. */
export const frontsOf = (surface: Surface, views: View[], grid: Grid): Float32Array[] => views.map((view) => frontOf(surface, view, grid));

/** The distance of the front point in every square of two pixels. */
function frontOf({ count, at }: Surface, { camera: { R, t, f, cx, cy }, size }: View, { origin, cell }: Grid): Float32Array {
  const wide = Math.ceil(size / 2);
  const front = new Float32Array(wide * wide).fill(Infinity);
  for (let i = 0; i < count; i++) {
    const x = origin[0] + (at[i * 3] + 0.5) * cell;
    const y = origin[1] + (at[i * 3 + 1] + 0.5) * cell;
    const z = origin[2] + (at[i * 3 + 2] + 0.5) * cell;
    const depth = R[6] * x + R[7] * y + R[8] * z + t[2];
    if (depth < cell) continue; // Level with the camera or behind it.
    const u = (f * (R[0] * x + R[1] * y + R[2] * z + t[0])) / depth + cx;
    const v = (f * (R[3] * x + R[4] * y + R[5] * z + t[1])) / depth + cy;
    if (!(u >= 0 && v >= 0 && u < size && v < size)) continue;
    const q = (v >> 1) * wide + (u >> 1);
    if (depth < front[q]) front[q] = depth;
  }
  return front;
}
