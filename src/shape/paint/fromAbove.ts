// A lamp hangs above, so what faces up is filmed much brighter than an upright side:
// up to twice as bright on real scans. Painted like that, the same yellow is olive
// on the sides of a cube. One position alone can't tell that from a darker colour.
// But once the object was turned over, the same spot was filmed facing up and
// facing sideways, and what changed is the light.

import { cross, normalize, solveSystem, type Vec3 } from '../vec';

/** What one picture shows of some points. */
export interface Lit {
  /** Up in the room, as the object lay in it then. */
  up: Vec3;
  /** A level direction in the room, the same one in all pictures. Without it, only light from above is looked for. */
  across?: Vec3;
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
export interface FromAbove extends Falls {
  /** The same for red, green and blue, each compared with all three together, and what of that all places have on average. None when the light is not known. */
  tint: (Falls & { usual: number })[];
}

interface Falls {
  a: number;
  b: number;
  /** How much more light comes from the two level directions, `across` and the one beside it, than from opposite. A window does that. */
  across: number;
  beside: number;
}

/** Nothing is known, or the light comes from everywhere alike. */
export const NONE: FromAbove = { a: 0, b: 0, across: 0, beside: 0, tint: [] };

/** How far the dark sides are lifted to the lit one, instead of that being darkened: at 0 they meet halfway. */
const LIFTED = 0.7;

const lessThanTop = ({ a, b, across, beside }: Falls, height: number, toAcross: number, toBeside: number): number =>
  (height > 0 ? a * (1 - height) + b * (1 - height * height) : a + b) - across * toAcross - beside * toBeside;

/** What a surface lacks compared to one that faces up. The other two say how far it faces the two level directions. */
export const missingAt = (light: FromAbove, height: number, toAcross = 0, toBeside = 0): number =>
  lessThanTop(light, height, toAcross, toBeside) + LIFTED * Math.hypot(light.across, light.beside);

/**
 * What it lacks of one colour, beyond that. A side that faces a warm lamp was filmed yellowish, and the same white elsewhere
 * was not. All of them together keep their tint: which light is white is for the camera to say, and not for the top.
 */
export const tintAt = ({ tint }: FromAbove, colour: number, height: number, toAcross = 0, toBeside = 0): number =>
  tint.length ? lessThanTop(tint[colour], height, toAcross, toBeside) - tint[colour].usual : 0;

const ROUNDS = 25;
/** For the tints. They are smaller, and what is odd is known by then. */
const TINT_ROUNDS = 8;
/** The most that light may change a tint, as a logarithm, and how little of a colour, with DARK in it, says nothing about that. */
const MOST_TINT = 0.35;
const TOO_LITTLE = Math.log(0.15);
/** How red, green and blue differ from all three together under a cooler lamp. Lamps are only ever warmer or cooler than each other. */
const COOLER: Vec3 = normalize([-0.35, 0.04, 0.65]);
/** The share of the tints found that has to be of that kind, before any is believed, and to believe them fully. Red and green come from pictures laid a little wrong. */
const LIKE_A_LAMP = 0.5;
const SURELY_A_LAMP = 0.8;
/** One in so many points is enough, and one in more as long as this many sightings are left. On four scans, 13,000 to 34,000 of them found the same light as every third point, but for 0.01. */
const EVERY = 3;
const SIGHTINGS = 40_000;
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

/** What the light is made of: how far a surface faces up, that squared, and how far it faces each of two level directions. */
const TERMS = 4;

/** Finds the light from above, and from the side, in pictures of an object that was turned over between them. */
export function fromAbove(facing: Float32Array, count: number, pictures: Lit[]): FromAbove {
  // The same points in every picture, or hardly any would be in two of them.
  const every = Math.max(EVERY, Math.floor(pictures.reduce((sum, { point }) => sum + point.length, 0) / SIGHTINGS));
  const sees = pictures.reduce((sum, { point }) => sum + point.reduce((more, i) => more + (i % every ? 0 : 1), 0), 0);
  const [of, by] = [new Int32Array(sees), new Int32Array(sees)];
  const [terms, bright, square] = [new Float32Array(sees * TERMS), new Float32Array(sees), new Float32Array(sees)];
  const colours = [0, 1, 2].map(() => new Float32Array(sees));
  // Of the height, and of the two level directions.
  const [lowest, highest] = [new Float32Array(count * TERMS).fill(Infinity), new Float32Array(count * TERMS).fill(-Infinity)];
  let n = 0;
  pictures.forEach(({ up, across, point, square: good, log }, s) => {
    const beside = across && cross(up, across);
    const toward = (way: Vec3, i: number) => facing[i * 3] * way[0] + facing[i * 3 + 1] * way[1] + facing[i * 3 + 2] * way[2];
    for (let j = 0; j < point.length; j++) {
      const i = point[j];
      if (i % every) continue;
      of[n] = i;
      by[n] = s;
      const t = n * TERMS;
      terms[t] = Math.max(0, toward(up, i));
      terms[t + 1] = terms[t] ** 2;
      if (across) terms[t + 2] = toward(across, i);
      if (beside) terms[t + 3] = toward(beside, i);
      bright[n] = Math.log(RED * Math.exp(log[j * 3]) + GREEN * Math.exp(log[j * 3 + 1]) + BLUE * Math.exp(log[j * 3 + 2]));
      square[n] = good[j];
      for (let k = 0; k < 3; k++) colours[k][n] = log[j * 3 + k];
      for (let c = 0; c < TERMS; c++) {
        lowest[i * TERMS + c] = Math.min(lowest[i * TERMS + c], terms[t + c]);
        highest[i * TERMS + c] = Math.max(highest[i * TERMS + c], terms[t + c]);
      }
      n++;
    }
  });
  let [seen, turnedUp, turnedAside] = [0, 0, 0];
  // Only one point in many is looked at. Counted anew, they lie close together in memory.
  const numbers = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const by = (c: number) => highest[i * TERMS + c] - lowest[i * TERMS + c];
    if (highest[i * TERMS] === -Infinity) continue;
    numbers[i] = seen++;
    if (by(0) > TURNED) turnedUp++;
    if (Math.max(by(2), by(3)) > TURNED) turnedAside++;
  }
  for (let j = 0; j < sees; j++) of[j] = numbers[of[j]];
  const [sureUp, sureAside] = [turnedUp, turnedAside].map((turned) => Math.min(1, turned / seen / ENOUGH));
  if (!sureUp && !sureAside) return NONE;

  const weight = square.slice();
  /** The light in these values. `odd` tells what a value counts for by how far it is off. */
  const lightIn = (values: Float32Array, weight: Float32Array, rounds: number, odd?: (off: number, j: number) => number): Float64Array => {
    const exposure = new Float64Array(pictures.length);
    let light: Float64Array = new Float64Array(TERMS);
    const lightOn = (j: number) => {
      let sum = 0;
      for (let c = 0; c < TERMS; c++) sum += light[c] * terms[j * TERMS + c];
      return sum;
    };
    for (let round = 0; round < rounds; round++) {
      // The own colour of every point, then the brightness of every picture, then the light. All is taken from the average
      // of each point: only how a point changes from picture to picture says something about light.
      const own = meanBy(of, seen, weight, (j) => values[j] - exposure[by[j]]);
      const usual = Array.from({ length: TERMS }, (_, c) => meanBy(of, seen, weight, (j) => terms[j * TERMS + c]));
      const [all, right] = [new Float64Array(TERMS * TERMS), new Float64Array(TERMS)];
      for (let c = 0; c < TERMS; c++) all[c * TERMS + c] = HOLD * sees;
      const off = new Float64Array(TERMS);
      for (let j = 0; j < sees; j++) {
        const v = values[j] - exposure[by[j]] - own[of[j]];
        for (let c = 0; c < TERMS; c++) off[c] = terms[j * TERMS + c] - usual[c][of[j]];
        for (let c = 0; c < TERMS; c++) {
          right[c] += weight[j] * off[c] * v;
          for (let d = 0; d < TERMS; d++) all[c * TERMS + d] += weight[j] * off[c] * off[d];
        }
      }
      light = solveSystem(all, right);
      const plain = meanBy(of, seen, weight, (j) => values[j] - exposure[by[j]] - lightOn(j));
      exposure.set(meanBy(by, pictures.length, weight, (j) => values[j] - plain[of[j]] - lightOn(j)));
      if (odd) for (let j = 0; j < sees; j++) weight[j] = odd(values[j] - plain[of[j]] - exposure[by[j]] - lightOn(j), j);
    }
    return light;
  };
  const [a, b, across, beside] = lightIn(bright, weight, ROUNDS, (off, j) => square[j] / (1 + (off / ODD) ** 2));
  const top = a + b;
  const share = top > 0 ? (SHARE * sureUp * Math.min(top, MOST)) / top : 0;
  const aside = sureAside * Math.min(1, MOST / 2 / Math.max(1e-9, Math.hypot(across, beside)));
  const enough = weight.map((w, j) => (colours.every((values) => values[j] > TOO_LITTLE) ? w : 0));
  const found = colours.map((values) => lightIn(values.map((v, j) => v - bright[j]), enough, TINT_ROUNDS));
  // Only what a cooler or a warmer lamp would do is kept, and none of it when that is the smaller part.
  const cooler = Array.from({ length: TERMS }, (_, c) => found.reduce((sum, light, k) => sum + light[c] * COOLER[k], 0));
  const trust = (values: (light: ArrayLike<number>) => number[], sure: number) => {
    const size = (light: ArrayLike<number>) => values(light).reduce((sum, v) => sum + v * v, 0);
    const like = size(cooler) / Math.max(1e-9, found.reduce((sum, light) => sum + size(light), 0));
    return (sure * Math.max(0, Math.min(1, (like - LIKE_A_LAMP) / (SURELY_A_LAMP - LIKE_A_LAMP)))) / Math.max(1, Math.sqrt(size(cooler)) / MOST_TINT);
  };
  const [down, side] = [trust((light) => [light[0] + light[1]], sureUp), trust((light) => [light[2], light[3]], sureAside)];
  const kept = cooler.map((v, c) => v * (c < 2 ? down : side));
  let [sum, total] = [0, 1e-9];
  for (let j = 0; j < sees; j++) {
    for (let c = 0; c < TERMS; c++) sum += enough[j] * kept[c] * terms[j * TERMS + c];
    total += enough[j];
  }
  const tint = COOLER.map((k) => ({ a: k * kept[0], b: k * kept[1], across: k * kept[2], beside: k * kept[3], usual: k * (kept[0] + kept[1] - sum / total) }));
  return { a: share && share * a, b: share && share * b, across: aside * across, beside: aside * beside, tint };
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
