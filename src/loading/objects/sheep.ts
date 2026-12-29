// The six sheep that float on both sheep matchas, and the matcha that they float on. Somebody
// draws them by hand, so no two are alike. `up` is how far a place is above the matcha.

import type { Vector } from '../splats.ts';
import { egg, melt, noise, soft } from './shape.ts';

export const [MATCHA, CREAM, SESAME]: [Vector, Vector, Vector] = [[0.54, 0.605, 0.13], [0.9, 0.89, 0.85], [0.05, 0.045, 0.042]];

/** A drop of sesame paste: where it is from the middle of the sheep, how large, which way it is longer, and how uneven its outline is. */
type Drop = [right: number, near: number, long: number, short: number, angle: number, uneven: number];
interface Sheep {
  /** Where it is, seen from above with its feet towards the viewer, and how far it is turned. */
  at: [number, number];
  turned: number;
  /** How far the cream has spread to the side and to the front, and how thick it is. */
  size: [number, number, number];
  /** Which outline it has: any number gives another one. */
  outline: number;
  /** Where the bottle was pulled off: where that tip stands, where it leans to, how high it is and how thick. Often it sinks back in. */
  tip?: [right: number, near: number, toRight: number, toNear: number, tall: number, thick: number];
  drops: Drop[];
}
const FLOCK: Sheep[] = [
  { at: [-0.35, -0.54], turned: 0.05, size: [0.168, 0.138, 0.026], outline: 1, tip: [-0.02, -0.01, 0.022, -0.01, 0.046, 0.042], drops: [[0.15, -0.07, 0.056, 0.038, 1.1, 0.16], [-0.09, 0.128, 0.036, 0.024, 0.1, 0.12], [0.055, 0.125, 0.032, 0.026, -0.4, 0.15]] },
  { at: [0.32, -0.5], turned: -0.1, size: [0.176, 0.128, 0.017], outline: 2, drops: [[0.158, -0.062, 0.05, 0.041, 0.6, 0.24], [-0.1, 0.112, 0.031, 0.027, 0.3, 0.1], [0.07, 0.124, 0.027, 0.024, 0, 0.2]] },
  { at: [-0.05, -0.02], turned: 0.13, size: [0.16, 0.146, 0.021], outline: 3, tip: [0.03, 0.02, -0.015, -0.015, 0.02, 0.05], drops: [[0.152, -0.05, 0.066, 0.036, 1.0, 0.12], [-0.086, 0.136, 0.034, 0.022, 0.2, 0.16], [0.062, 0.142, 0.033, 0.026, 0.1, 0.12]] },
  { at: [0.61, 0.07], turned: -0.04, size: [0.18, 0.15, 0.023], outline: 4, drops: [[0.158, -0.086, 0.055, 0.043, 0.8, 0.13], [-0.066, 0.146, 0.037, 0.029, -0.1, 0.14], [0.088, 0.13, 0.034, 0.027, 0.3, 0.12]] },
  { at: [-0.6, 0.2], turned: 0.02, size: [0.158, 0.134, 0.019], outline: 5, tip: [-0.045, 0.012, -0.018, 0.004, 0.03, 0.036], drops: [[0.144, -0.05, 0.054, 0.044, 1.3, 0.18], [-0.096, 0.112, 0.042, 0.029, 0.15, 0.13], [0.05, 0.13, 0.036, 0.03, 0, 0.14]] },
  { at: [0.1, 0.57], turned: 0.09, size: [0.186, 0.152, 0.028], outline: 6, tip: [0.02, -0.035, 0.008, 0.018, 0.036, 0.034], drops: [[0.156, -0.092, 0.06, 0.04, 0.5, 0.2], [-0.092, 0.144, 0.043, 0.034, 0.2, 0.1], [0.07, 0.15, 0.039, 0.032, -0.2, 0.15], [0.225, -0.1, 0.045, 0.011, 0.12, 0]] },
];
/** How far they are turned, so that they stand upright once the object is finished and has begun to turn. */
const [COS, SIN] = [Math.cos(0.3), Math.sin(0.3)];
/** How far the middle of a drop bulges. */
const DROP = 0.003;
/** How softly the cream runs into the matcha at its edge. */
const SOAKED = 0.022;

/** How much farther out than round an outline is in this direction. */
const wobble = (angle: number, which: number) => 0.5 * Math.sin(2 * angle + which * 2.3) + 0.33 * Math.sin(3 * angle + which * 4.1) + 0.2 * Math.sin(5 * angle + which * 1.7);

/**
 * How far a place is from the surface of the drink, and what is on it there: matcha, or the
 * nearest sheep. Its wool is a dollop of cream that has run flat, and drops of sesame paste
 * that soak into both are its face and feet.
 */
export function surface(x: number, up: number, z: number): [distance: number, colour: Vector] {
  // None reaches higher than this.
  if (up > 0.12) return [up - 0.08, MATCHA];
  const [right, near] = [x * COS + z * SIN, z * COS - x * SIN];
  let [which, gap] = [0, Infinity];
  for (let i = 0; i < FLOCK.length; i++) {
    const far = Math.hypot(right - FLOCK[i]!.at[0], near - FLOCK[i]!.at[1]);
    if (far < gap) [which, gap] = [i, far];
  }
  if (gap > 0.32) return [Math.min(up, gap - 0.28), MATCHA];
  const { at, turned, size, outline, tip, drops } = FLOCK[which]!;
  const [cos, sin] = [Math.cos(turned), Math.sin(turned)];
  const [a, b] = [(right - at[0]) * cos + (near - at[1]) * sin, (near - at[1]) * cos - (right - at[0]) * sin];

  const wide = 1 + 0.075 * wobble(Math.atan2(b, a), outline);
  // It is not quite level either.
  const thick = size[2] * (1 + 0.5 * (noise(a * 9, outline * 7, b * 9) - 0.5));
  let raised = 0;
  if (tip) {
    const [fromA, fromB, toA, toB, tall, fat] = tip;
    // It gets thinner upwards, and bends over more and more.
    const share = Math.min(1, Math.max(0, up / (tall + thick))) ** 2;
    const off = ((a - fromA - toA * share) ** 2 + (b - fromB - toB * share) ** 2) / (fat * fat);
    raised = tall * (1 + off) ** -1.5;
  }
  const slant = raised ? 0.75 : 1;
  const wool = egg([a / wide, up - raised, b / wide], [0, -0.004, 0], [size[0], thick + 0.004, size[1]]) * slant;

  let outside = Infinity;
  for (let i = 0; i < drops.length; i++) {
    const [dropA, dropB, long, short, angle, uneven] = drops[i]!;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const [along, across] = [(a - dropA) * c + (b - dropB) * s, (b - dropB) * c - (a - dropA) * s];
    const edge = 1 + uneven * wobble(Math.atan2(across / short, along / long), outline * 3 + i);
    outside = Math.min(outside, egg([along / edge, 0, across / edge], [0, 0, 0], [long, 1, short]));
  }
  const distance = melt(wool, up, SOAKED);
  if (outside < 0) return [distance - DROP * soft(0, 0.024, -outside), SESAME];
  return [distance, wool < up ? CREAM : MATCHA];
}

/** What the colour of the cream is multiplied with: it is a little uneven, and takes on some green where it runs out thin. */
export function cream(x: number, up: number, z: number): Vector {
  const [thin, uneven] = [1 - soft(0.001, 0.014, up), 1 + 0.07 * (noise(x * 11, 3, z * 11) - 0.5)];
  return [uneven * (1 - 0.1 * thin), uneven * (1 - 0.05 * thin), uneven * (1 - 0.3 * thin)];
}

/** How far the surface of the matcha is from level: it was poured, and is not quite at rest. */
export const swell = (x: number, z: number) => 0.012 * (noise(x * 2.3 + 5, 1, z * 2.3) - 0.5) + 0.004 * (noise(x * 6, 4, z * 6 + 3) - 0.5);

/** Streaks of foam: how far out they are, at which angle, how long and how wide, and how pale. */
const STREAKS = [[0.8, 2.75, 0.42, 0.05, 0.9], [0.7, 1.35, 0.35, 0.06, 0.8], [0.8, 0.35, 0.3, 0.035, 0.5], [0.34, 2.3, 0.6, 0.03, 0.4], [0.42, -0.75, 0.5, 0.03, 0.45], [0.75, -1.05, 0.4, 0.04, 0.85], [0.86, 1.9, 0.35, 0.05, 0.55]] as const;
/** Where the last of the foam has gathered at the edge. */
const [GATHERED, REACH] = [-1.95, 0.7];
const FOAM: Vector = [0.26, 0.24, 1.7];
/** Splats no larger than this can show all that. */
export const FINE = 0.0115;

/** What the colour of the matcha's surface is multiplied with: it is whisked, so it is all tiny bubbles, streaks and swirls. */
export function foam([x, , z]: Vector): Vector {
  // The swirl of the pour bends everything on it.
  const [u, v] = [x + 0.16 * (noise(x * 2.6, 11, z * 2.6) - 0.5), z + 0.16 * (noise(x * 2.6, 17, z * 2.6) - 0.5)];
  const [around, angle] = [Math.hypot(u, v), Math.atan2(v, u)];
  let pale = 0;
  for (const [out, at, long, wide, much] of STREAKS) {
    const turned = ((angle - at + 5 * Math.PI) % (2 * Math.PI)) - Math.PI;
    // Each winds a little inwards, with a clear edge outside, and runs out softly inside.
    const off = (around - out + 0.14 * turned) / wide;
    pale += much * Math.exp(-((off > 0 ? off * 2.6 : off * 0.8) ** 2) - (turned / long) ** 2);
  }
  const gathered = soft(0, 0.05, u * Math.cos(GATHERED) + v * Math.sin(GATHERED) - REACH);
  pale = Math.min(1, pale * (0.55 + 1.1 * noise(u * 9, 3, v * 9)) + gathered * (0.35 + 0.6 * noise(u * 13, 8, v * 13)));
  // Darker and lighter bands lie next to each other, as they were stirred in.
  const band = noise(around * 5.5 + 0.7 * angle, 6, noise(u * 1.7, 2, v * 1.7) * 5) - 0.5;
  const grain = noise(x * 48, 1, z * 48) - 0.5 + 0.45 * (noise(x * 21, 5, z * 21) - 0.5);
  const bright = 1 + 0.17 * band + (0.11 + 0.1 * pale) * grain - bubble(x, z, 0.03 + 0.4 * pale);
  return FOAM.map((value) => (1 + value * pale) * bright) as Vector;
}

/** How dark a burst bubble makes it there, if there is one. `share` is how many of the places for one have it. */
function bubble(x: number, z: number, share: number): number {
  const [i, j] = [Math.floor(x / 0.06), Math.floor(z / 0.06)];
  const random = (salt: number) => {
    const value = Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453;
    return value - Math.floor(value);
  };
  if (random(1) > share) return 0;
  const size = 0.006 + 0.008 * random(2) ** 2;
  const far = Math.hypot(x - (i + 0.3 + 0.4 * random(3)) * 0.06, z - (j + 0.3 + 0.4 * random(4)) * 0.06);
  return 0.15 * (1 - soft(size * 0.6, size * 1.5, far));
}
