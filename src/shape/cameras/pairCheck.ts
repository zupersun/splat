// Which of the matches between two pictures one motion of the camera explains.
// The others only look alike. Splat.js does this too, in pairworker.js, but it
// misses many, and draws lots by the pair's place in a list that is only known
// when all pictures are there. Here the two pictures alone decide, so it can be
// done beforehand.

import { estimateE, makeRng, sampsonError2 } from 'splat.js/geometry';
import type { PictureFeatures } from './features';
import { add, cross, dot, length, multiply, normalize, scale, solveSystem, transpose, turn, turnAround, type Mat3, type Motion, type Vec3 } from '../vec';

export interface PairToCheck {
  /** Numbers of the pictures. */
  a: number;
  b: number;
  /** Where the matches are, two numbers each, from the middle and in focal lengths. */
  x1: Float32Array;
  x2: Float32Array;
  /** In pixels. */
  focal: number;
}

/** With fewer matches Splat.js does not look at a pair. */
export const FEWEST = 25;
/** Pixels a match may be off. As in Splat.js. */
const OFF = 2.5;
/** Matches that a motion is guessed from, how many guesses at most, and how many matches must agree with the best. */
const SAMPLE = 8;
const TRIES = 600;
const FEWEST_AGREEING = 12;
/** A guess that explains this share of what the best guess did is fine-tuned too. */
const PROMISING = 0.6;
/** See `tune`. */
const ROUNDS = 12;
const REACH = 5;

/** `matches` holds two features at a time. `lens` is the focal length as a share of the longer side. The numbers are those that Splat.js works out. */
export function pairToCheck(first: PictureFeatures, second: PictureFeatures, a: number, b: number, matches: number[], lens: number): PairToCheck {
  const focal = lens * Math.max(first.width, first.height);
  const placesIn = ({ room: { x, y }, width, height }: PictureFeatures, from: number) => {
    const out = new Float32Array(matches.length);
    for (let k = 0; k < matches.length; k += 2) {
      out[k] = (x[matches[k + from]] - width / 2) / focal;
      out[k + 1] = (y[matches[k + from]] - height / 2) / focal;
    }
    return out;
  };
  return { a, b, x1: placesIn(first, 0), x2: placesIn(second, 1), focal };
}

/** The numbers of the matches that agree. Null when too few do. */
export function checkPair({ a, b, x1, x2, focal }: PairToCheck): Int32Array | null {
  const count = x1.length / 2;
  if (count < SAMPLE) return null;
  const places = (xs: Float32Array) => Array.from({ length: count }, (_, k): [number, number] => [xs[k * 2], xs[k * 2 + 1]]);
  const [first, second] = [places(x1), places(x2)];
  const near = (OFF / focal) ** 2;
  const agreeWith = (E: ArrayLike<number>) => {
    const agreeing: number[] = [];
    for (let k = 0; k < count; k++) if (sampsonError2(E, first[k], second[k]) < near) agreeing.push(k);
    return agreeing;
  };
  const random = makeRng(a * 1000 + b);
  const sample: number[] = [];
  let [best, bestGuess, tries] = [[] as number[], 0, TRIES];
  for (let n = 0; n < tries; n++) {
    sample.length = 0;
    while (sample.length < SAMPLE) {
      const k = (random() * count) | 0;
      if (!sample.includes(k)) sample.push(k);
    }
    const guess = estimateE(first, second, sample);
    if (!guess) continue;
    const explained = agreeWith(guess.E);
    if (explained.length <= bestGuess * PROMISING) continue;
    bestGuess = Math.max(bestGuess, explained.length);
    const { R, t } = tune(motionFrom(guess), first, second, near);
    const tuned = agreeWith(essential(R, t));
    const better = tuned.length >= explained.length ? tuned : explained;
    if (better.length <= best.length) continue;
    best = better;
    // Enough to have met one sample without a wrong match, but for one time in 1000.
    const clean = (best.length / count) ** SAMPLE;
    // log1p, because 1 - clean is exactly 1 after a bad first guess, and the search would end there.
    tries = Math.min(TRIES, Math.max(n + 1, Math.ceil(Math.log(1e-3) / Math.log1p(-clean))));
  }
  return best.length < FEWEST_AGREEING ? null : Int32Array.from(best);
}

/**
 * Moves the second camera until it explains the matches near it as well as it
 * can. A guess from eight matches, each a pixel off, is wrong enough to miss a
 * quarter of those that belong, and which ones was a matter of luck: two draws
 * agreed about 42% of the matches. With this they agree about 97%, and 2% are
 * missed. It begins with matches up to five times as far off as may be, because
 * those that belong are not near yet.
 */
export function tune({ R, t }: Motion, first: [number, number][], second: [number, number][], near: number): Motion {
  for (let round = 0; round < ROUNDS; round++) {
    const limit = near * Math.max(1, REACH ** 2 * (1 - round / (ROUNDS - 1)));
    const p = normalize(cross(t, Math.abs(t[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0]));
    const q = cross(t, p);
    const E = essential(R, t);
    // Three numbers turn the camera, two change where it went. How far cannot be told.
    const [normal, aim, slope] = [new Float64Array(25), new Float64Array(5), new Float64Array(5)];
    for (let k = 0; k < first.length; k++) {
      const [x, y] = first[k];
      const [u, v] = second[k];
      const [a, b, c] = [E[0] * x + E[1] * y + E[2], E[3] * x + E[4] * y + E[5], E[6] * x + E[7] * y + E[8]];
      const [d, e] = [E[0] * u + E[3] * v + E[6], E[1] * u + E[4] * v + E[7]];
      const miss = u * a + v * b + c;
      const spread = a * a + b * b + d * d + e * e;
      const off = (miss * miss) / spread;
      if (!(off < limit)) continue;
      const weight = (1 - off / limit) ** 2 / spread;
      const turned = turn(R, [x, y, 1]);
      const there: Vec3 = [u, v, 1];
      const byTurn = cross(turned, cross(there, t));
      const byMove = cross(turned, there);
      slope.set([...byTurn, dot(byMove, p), dot(byMove, q)]);
      for (let i = 0; i < 5; i++) {
        aim[i] -= weight * slope[i] * miss;
        for (let j = 0; j < 5; j++) normal[i * 5 + j] += weight * slope[i] * slope[j];
      }
    }
    for (let i = 0; i < 5; i++) normal[i * 6] = normal[i * 6] * (1 + 1e-6) + 1e-15;
    const step = solveSystem(normal, aim);
    if (!step.every(Number.isFinite)) break;
    const by: Vec3 = [step[0], step[1], step[2]];
    if (length(by) > 1e-12) R = multiply(turnAround(normalize(by), length(by)), R);
    t = normalize(add(t, add(scale(p, step[3]), scale(q, step[4]))));
    if (Math.hypot(...step) < 1e-7) break;
  }
  return { R, t };
}

/** Of the four motions that explain the same matches as this guess, any one. */
export function motionFrom({ U, V }: { U: ArrayLike<number>; V: ArrayLike<number> }): Motion {
  const R = multiply(multiply(Array.from(U), QUARTER), transpose(Array.from(V)));
  const isMirrored = dot([R[0], R[1], R[2]], cross([R[3], R[4], R[5]], [R[6], R[7], R[8]])) < 0;
  return { R: isMirrored ? R.map((v) => -v) : R, t: normalize([U[2], U[5], U[8]]) };
}

export const essential = (R: Mat3, t: Vec3): Mat3 => multiply([0, -t[2], t[1], t[2], 0, -t[0], -t[1], t[0], 0], R);
const QUARTER: Mat3 = [0, -1, 0, 1, 0, 0, 0, 0, 1];
