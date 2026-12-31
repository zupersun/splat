// How the phone moved between the two pictures that the camera solver starts
// from. The usual way guesses from eight matches at a time, and takes the guess
// that explains the most of them. From above, two pictures share little but the
// table, and on something flat eight matches say next to nothing: in one film
// that way was right for 18 of 160 pairs, though it explained most matches of
// each. All that follows is then built on a wrong start. Here two more guesses
// come from how the flat thing is stretched, every guess is first moved to where
// it fits best, and a place behind the phone counts as not explained. In that
// film this is right for 155 of the 160.

import { estimateE, jacobiEigen, makeRng, sampsonError2, selectPose } from 'splat.js/geometry';
import { stretch } from './flat';
import { essential, motionFrom, tune } from './pairCheck';
import { add, cross, dot, multiply, normalize, scale, subtract, transpose, turn, turnAround, type Mat3, type Motion, type Vec3 } from '../vec';

type Place = [number, number];
/** What Splat.js works with from here on. The first camera is the zero of both. */
export interface StartMotion {
  /** Numbers of the matches that it explains. */
  inliers: number[];
  pose: { R: Mat3; t: Vec3; goodFrac: number; medianAngle: number };
}

/** Pixels a match may be off. As in Splat.js. */
const OFF = 2.5;
/** Matches per guess, and guesses. */
const SAMPLE = 8;
const TRIES = 15;
/** Guesses at how a flat thing is stretched. */
const FLAT_TRIES = 100;
/** So many matches tell the guesses apart. */
const COMPARED = 200;

/** Where the matches are, in focal lengths from the middle. `focal` is in pixels. Null when nothing explains them. */
export function startMotion(first: Place[], second: Place[], focal: number): StartMotion | null {
  if (first.length < SAMPLE) return null;
  const near = (OFF / focal) ** 2;
  const step = Math.ceil(first.length / COMPARED);
  const [some, others] = [first, second].map((all) => all.filter((_, k) => k % step === 0));
  let best: (Motion & { fits: number }) | undefined;
  for (const guess of [...ifFlat(some, others, focal), ...anyhow(some, others)]) {
    const found = inFront(tune(guess, some, others, near), some, others, near);
    if (found.fits > (best?.fits ?? 0)) best = found;
  }
  if (!best) return null;
  const E = essential(best.R, best.t);
  const inliers = first.flatMap((place, k) => (sampsonError2(E, place, second[k]) < near ? [k] : []));
  const pose = selectPose([best], first, second, inliers);
  return pose && { inliers, pose: { ...pose, R: best.R, t: best.t } };
}

/** Guesses from any eight matches. */
function anyhow(first: Place[], second: Place[]): Motion[] {
  const random = makeRng(first.length);
  return Array.from({ length: TRIES }, () => {
    const sample = new Set<number>();
    while (sample.size < Math.min(SAMPLE, first.length)) sample.add((random() * first.length) | 0);
    return estimateE(first, second, [...sample]);
  }).flatMap((guess) => (guess ? [motionFrom(guess)] : []));
}

/**
 * The two motions that explain how a flat thing is stretched from one picture to the next (the method of Ma, Soatto,
 * Košecká and Sastry). What stands out of it tells which one is right.
 */
function ifFlat(first: Place[], second: Place[], focal: number): Motion[] {
  const inPixels = stretch(first.map(([x, y], k) => [x * focal, y * focal, second[k][0] * focal, second[k][1] * focal]), FLAT_TRIES);
  if (!inPixels) return [];
  const H = inPixels.map((v, k) => (k === 2 || k === 5 ? v / focal : k > 5 && k < 8 ? v * focal : v));
  const { vals, vecs } = jacobiEigen(multiply(transpose(H), H), 3);
  const [long, middle, short] = Array.from(vals, (v) => v / vals[1]);
  if (!(long - short > 1e-6) || !middle) return [];
  const S = H.map((v) => v / Math.sqrt(vals[1]));
  const [a, b, c] = [0, 1, 2].map((k): Vec3 => [vecs[k], vecs[3 + k], vecs[6 + k]]);
  return [1, -1].map((side) => {
    const u = scale(add(scale(a, Math.sqrt(Math.max(0, 1 - short))), scale(c, side * Math.sqrt(Math.max(0, long - 1)))), 1 / Math.sqrt(long - short));
    const n = cross(b, u);
    const [Sb, Su] = [turn(S, b), turn(S, u)];
    const Sn = cross(Sb, Su);
    const R = [0, 1, 2].flatMap((r) => [0, 1, 2].map((k) => Sb[r] * b[k] + Su[r] * u[k] + Sn[r] * n[k]));
    return { R, t: normalize(subtract(turn(S, n), turn(R, n))) };
  });
}

/** Four motions explain the same matches. This is the one with the most of the places in front of both cameras, and `fits` says how many and how well. */
function inFront({ R, t }: Motion, first: Place[], second: Place[], near: number): Motion & { fits: number } {
  const E = essential(R, t);
  const turns = [R, multiply(turnAround(t, Math.PI), R)];
  const fits = [0, 0, 0, 0];
  for (let k = 0; k < first.length; k++) {
    const fit = 1 - sampsonError2(E, first[k], second[k]) / near;
    if (!(fit > 0)) continue;
    const there: Vec3 = [second[k][0], second[k][1], 1];
    for (let i = 0; i < 2; i++) {
      const ray = turn(turns[i], [first[k][0], first[k][1], 1]);
      const across = cross(ray, there);
      const [far, farThere] = [dot(cross(there, t), across), dot(cross(ray, t), across)];
      if (far > 0 && farThere > 0) fits[i * 2] += fit;
      else if (far < 0 && farThere < 0) fits[i * 2 + 1] += fit;
    }
  }
  const most = fits.indexOf(Math.max(...fits));
  return { R: turns[most >> 1], t: most % 2 ? [-t[0], -t[1], -t[2]] : t, fits: fits[most] };
}
