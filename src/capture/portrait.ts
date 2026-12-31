// What the object looks like in one picture, small enough to compare with all
// the others. When it looks different though the phone hardly moved, something
// happened to it: it was turned, or something covers a part. That is the same
// for every hand, glove and tool, because nothing here looks at those.

import { INSIDE } from '../cutout/masks';
import { LENS, rollAt, uprightAxes, type Axes } from './motion';

/** Longest side, in pixels, of the pictures this is made from. */
export const PORTRAIT_PIXELS = 240;
/** Squares across, and spots looked at in each, both ways. */
const SQUARES = 20;
const SPOTS = 3;
/** Width of the whole, in sides of a square as large as the object. */
const WIDTH = 2;
/** How far colours differ by chance, squared. Something of one colour is told apart by its outline alone. */
const NOISE = 16;
/** Smaller than this many pixels there is nothing to compare. */
const SMALLEST = 30;

export interface Portrait {
  /** For every square, the share of it that is object, from 0 to 255. */
  filled: Uint8Array;
  /** Red, green and blue of that part. */
  colours: Uint8Array;
}

/**
 * `rgba` and `mask` show the same picture. Null when the object is not in it.
 * With `up`, see `upFrom`, it comes out upright however the phone was rolled.
 */
export function portraitOf(rgba: Uint8ClampedArray, mask: Uint8Array, width: number, height: number, up?: Axes): Portrait | null {
  let [sumX, sumY, area] = [0, 0, 0];
  mask.forEach((value, i) => {
    if (value < INSIDE) return;
    sumX += i % width;
    sumY += Math.floor(i / width);
    area++;
  });
  if (area < SMALLEST) return null;
  const step = (WIDTH * Math.sqrt(area)) / SQUARES / SPOTS;
  const [middleX, middleY] = [sumX / area + 0.5, sumY / area + 0.5];
  const focal = LENS * Math.max(width, height);
  const { right, down } = uprightAxes(up ? rollAt(up, [(middleX - width / 2) / focal, (middleY - height / 2) / focal, 1]) : 0);
  const filled = new Uint8Array(SQUARES ** 2);
  const sums = new Float32Array(SQUARES ** 2 * 3);
  const counts = new Uint8Array(SQUARES ** 2);
  for (let j = 0; j < SQUARES * SPOTS; j++) {
    for (let i = 0; i < SQUARES * SPOTS; i++) {
      const [a, b] = [i, j].map((n) => (n + 0.5 - (SQUARES * SPOTS) / 2) * step);
      const [x, y] = [Math.floor(middleX + a * right[0] + b * down[0]), Math.floor(middleY + a * right[1] + b * down[1])];
      if (x < 0 || y < 0 || x >= width || y >= height || mask[y * width + x] < INSIDE) continue;
      const square = Math.floor(j / SPOTS) * SQUARES + Math.floor(i / SPOTS);
      counts[square]++;
      for (let k = 0; k < 3; k++) sums[square * 3 + k] += rgba[(y * width + x) * 4 + k];
    }
  }
  counts.forEach((count, square) => { filled[square] = (255 * count) / SPOTS ** 2; });
  return { filled, colours: Uint8Array.from(sums, (sum, i) => sum / (counts[Math.floor(i / 3)] || 1)) };
}

/** From about 0 to 1: how well the outlines cover each other, times how well the colours in them go together, whatever the light. */
export function alike(a: Portrait, b: Portrait): number {
  const common = a.filled.map((share, i) => Math.min(share, b.filled[i]));
  const means = [0, 0, 0, 0, 0, 0];
  let [shared, all] = [0, 0];
  common.forEach((share, i) => {
    shared += share;
    all += Math.max(a.filled[i], b.filled[i]);
    for (let k = 0; k < 3; k++) {
      means[k] += share * a.colours[i * 3 + k];
      means[k + 3] += share * b.colours[i * 3 + k];
    }
  });
  if (!shared) return 0;
  let [ab, aa, bb] = [0, 0, 0];
  common.forEach((share, i) => {
    for (let k = 0; k < 3; k++) {
      const [p, q] = [a.colours[i * 3 + k] - means[k] / shared, b.colours[i * 3 + k] - means[k + 3] / shared];
      ab += share * p * q;
      aa += share * p * p;
      bb += share * q * q;
    }
  });
  const noise = NOISE * shared;
  return ((shared / all) * (ab + noise)) / (Math.sqrt(aa * bb) + noise);
}
