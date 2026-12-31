// A lamp hangs above, so what faces up is filmed much brighter than an upright side:
// up to twice as bright on real scans. Painted like that, the same yellow is olive
// on the sides of a cube. One position alone can't tell that from a darker colour.
// But once the object was turned over, the same spot was filmed facing up and
// facing sideways, and what changed is the light.

import type { Vec3 } from './vec';

/** What one picture shows of some points. */
export interface Lit {
  /** Up in the room, as the object lay in it then. */
  up: Vec3;
  point: Int32Array;
  /** What each of them counts for. */
  square: Float32Array;
  /** The logarithm of the colour there. */
  log: Float32Array;
}

/**
 * How the light on a surface depends on how far it faces up, from 0 to 1: `a * height + b * height²`, as a logarithm.
 * What faces down counts as upright. It is about as dark on real scans, and pictures show too little of it to tell.
 */
export interface FromAbove {
  a: number;
  b: number;
}

/** Nothing is known, or the light comes from everywhere alike. */
export const NONE: FromAbove = { a: 0, b: 0 };

/** What a surface lacks compared to one that faces up. */
export const missingAt = ({ a, b }: FromAbove, height: number): number => (height > 0 ? a * (1 - height) + b * (1 - height * height) : a + b);

const ROUNDS = 25;
/** One in so many points is enough. */
const EVERY = 3;
/** Keeps both numbers small where the pictures do not tell them apart. */
const HOLD = 1e-3;
/** Differences larger than this are more likely shine, or a mismatch, than light. */
const ODD = 0.15;
/** Points that turned less than this towards the light say nothing: 1 is from upright to facing up. */
const TURNED = 0.5;
/** Share of the points that has to have turned before it is believed fully. */
const ENOUGH = 0.08;
/** Most that facing up can add, as a logarithm. */
const MOST = Math.log(2);
/** So much of it is taken away. Without any shadow, sides looked like stickers, and red and yellow like neon. */
const SHARE = 0.65;
/** What each colour adds to brightness. */
const RED = 0.3;
const GREEN = 0.6;
const BLUE = 0.1;

/** Finds the light from above in pictures of an object that was turned over between them. */
export function fromAbove(facing: Float32Array, count: number, pictures: Lit[]): FromAbove {
  // The same points in every picture, or hardly any would be in two of them.
  const sees = pictures.reduce((sum, { point }) => sum + point.reduce((more, i) => more + (i % EVERY ? 0 : 1), 0), 0);
  const [of, by] = [new Int32Array(sees), new Int32Array(sees)];
  const [height, bright, square] = [new Float32Array(sees), new Float32Array(sees), new Float32Array(sees)];
  const [lowest, highest] = [new Float32Array(count).fill(Infinity), new Float32Array(count).fill(-Infinity)];
  let n = 0;
  pictures.forEach(({ up, point, square: good, log }, s) => {
    for (let j = 0; j < point.length; j++) {
      const i = point[j];
      if (i % EVERY) continue;
      of[n] = i;
      by[n] = s;
      height[n] = Math.max(0, facing[i * 3] * up[0] + facing[i * 3 + 1] * up[1] + facing[i * 3 + 2] * up[2]);
      bright[n] = Math.log(RED * Math.exp(log[j * 3]) + GREEN * Math.exp(log[j * 3 + 1]) + BLUE * Math.exp(log[j * 3 + 2]));
      square[n] = good[j];
      lowest[i] = Math.min(lowest[i], height[n]);
      highest[i] = Math.max(highest[i], height[n]);
      n++;
    }
  });
  let [seen, turned] = [0, 0];
  // Only one point in many is looked at. Counted anew, they lie close together in memory.
  const numbers = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    if (highest[i] === -Infinity) continue;
    numbers[i] = seen++;
    if (highest[i] - lowest[i] > TURNED) turned++;
  }
  for (let j = 0; j < sees; j++) of[j] = numbers[of[j]];
  const sure = Math.min(1, turned / seen / ENOUGH);
  if (!turned) return NONE;

  const weight = square.slice();
  const exposure = new Float64Array(pictures.length);
  let [a, b] = [0, 0];
  for (let round = 0; round < ROUNDS; round++) {
    // The own colour of every point, then the brightness of every picture, then the light. Heights are taken from the average
    // of each point: only how a point changes from picture to picture says something about light.
    const own = meanBy(of, seen, weight, (j) => bright[j] - exposure[by[j]]);
    const [high, higher] = [meanBy(of, seen, weight, (j) => height[j]), meanBy(of, seen, weight, (j) => height[j] ** 2)];
    let [hh, hq, qq, hv, qv] = [HOLD * sees, 0, HOLD * sees, 0, 0];
    for (let j = 0; j < sees; j++) {
      const i = of[j];
      const h = height[j] - high[i];
      const q = height[j] ** 2 - higher[i];
      const v = bright[j] - exposure[by[j]] - own[i];
      hh += weight[j] * h * h;
      hq += weight[j] * h * q;
      qq += weight[j] * q * q;
      hv += weight[j] * h * v;
      qv += weight[j] * q * v;
    }
    const all = hh * qq - hq * hq;
    a = (qq * hv - hq * qv) / all;
    b = (hh * qv - hq * hv) / all;
    const light = (j: number) => a * height[j] + b * height[j] ** 2;
    const plain = meanBy(of, seen, weight, (j) => bright[j] - exposure[by[j]] - light(j));
    exposure.set(meanBy(by, pictures.length, weight, (j) => bright[j] - plain[of[j]] - light(j)));
    for (let j = 0; j < sees; j++) weight[j] = square[j] / (1 + ((bright[j] - plain[of[j]] - exposure[by[j]] - light(j)) / ODD) ** 2);
  }
  const top = a + b;
  if (!(top > 0)) return NONE;
  const share = (SHARE * sure * Math.min(top, MOST)) / top;
  return { a: share * a, b: share * b };
}

function meanBy(of: Int32Array, groups: number, weight: Float32Array, value: (j: number) => number): Float64Array {
  const [sum, total] = [new Float64Array(groups), new Float64Array(groups).fill(1e-9)];
  for (let j = 0; j < of.length; j++) {
    sum[of[j]] += weight[j] * value(j);
    total[of[j]] += weight[j];
  }
  for (let g = 0; g < groups; g++) sum[g] /= total[g];
  return sum;
}
