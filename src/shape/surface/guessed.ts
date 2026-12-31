// Lines up guessed depths with what is known of an object. A small model guesses from the looks of a picture how far
// away everything is, but not in our units: a guess is right up to a factor and, less so, a shift. Both are found by
// comparing it with the shape so far, where most of that is right.

import { disagreement } from './agreement';
import type { DepthMap } from './depth';
import type { Grid } from '../grid';
import type { Place } from '../place';
import type { Lens, View } from '../shot';
import { positionOf } from '../vec';

/** A guess about one view: how far away everything is, up to a factor, and the focal length it was made for, in picture widths. */
export interface Guess {
  depth: Float32Array;
  lens: number;
}

export interface Help {
  /** One for every picture. Null where there is none. */
  guesses: (Guess | null)[];
  log?(line: string): void;
}

/** A guess as it was made: about a square window of the whole picture. All lengths are in widths of the picture. */
export interface WindowGuess extends Guess {
  /** Pixels a side. */
  size: number;
  window: { x: number; y: number; size: number };
}

/** Only every so many pixels are compared, at least this far inside the outline. */
const EVERY = 3;
const INSIDE = -3;
/** How much deeper or flatter the object may be than the guess says, once the lens is allowed for, and how far off in the middle, in reaches. */
const RELIEF = 1.6;
const OFF = 0.06;
/** Rounds in which places that do not fit count less and less. */
const ROUNDS = 12;
/** Fewer places than this say nothing. */
const FEWEST = 60;

/**
 * `lens` is the focal length that the guess was made for, in picture widths. A lens twice as long shows the same relief
 * from twice as far away, so half as much of the distance.
 *
 * `distance` is that of a shape, in any unit, below 0 inside. Gives null for a guess that does not fit.
 */
export function lineUp(guess: Float32Array, lens: number, view: View, edge: Float32Array, distance: Float32Array, grid: Grid, reach: number): { depth: Float32Array; off: number; relief: number } | null {
  const { size } = view;
  const expected = (lens * size) / view.camera.f;
  const guessed: number[] = [];
  const known: number[] = [];
  for (let y = 1; y < size; y += EVERY) {
    for (let x = 1; x < size; x += EVERY) {
      const q = y * size + x;
      if (edge[q] > INSIDE || !(guess[q] > 0)) continue;
      const d = firstHit(x + 0.5, y + 0.5, view, distance, grid);
      if (d) { guessed.push(guess[q]); known.push(d); }
    }
  }
  if (guessed.length < FEWEST) return null;
  const middleG = median(guessed);
  const middleK = median(known);
  let [relief, shift] = [expected, 0];
  let off = Infinity;
  const weights = new Float64Array(guessed.length).fill(1);
  for (let round = 0; round < ROUNDS; round++) {
    let [w, u, v, uu, uv] = [0, 0, 0, 0, 0];
    for (let i = 0; i < guessed.length; i++) {
      const a = (guessed[i] / middleG - 1) * middleK;
      const b = known[i] - middleK;
      w += weights[i]; u += weights[i] * a; v += weights[i] * b; uu += weights[i] * a * a; uv += weights[i] * a * b;
    }
    const spread = uu - (u * u) / w;
    relief = spread > 0 ? Math.max(expected / RELIEF, Math.min(expected * RELIEF, (uv - (u * v) / w) / spread)) : expected;
    shift = (v - relief * u) / w;
    const errors = guessed.map((g, i) => Math.abs(relief * (g / middleG - 1) * middleK + shift - (known[i] - middleK)));
    off = median(errors);
    const limit = 2.5 * off + 1e-6 * middleK;
    for (let i = 0; i < errors.length; i++) weights[i] = 1 / (1 + (errors[i] / limit) ** 2);
  }
  if (off > OFF * reach) return null;
  return { depth: guess.map((g) => (g > 0 ? middleK + shift + relief * (g / middleG - 1) * middleK : 0)), off: off / reach, relief: relief / expected };
}

/** How far away the shape is along a line of sight, along the camera's z. 0 if it is missed. */
export function firstHit(x: number, y: number, { camera }: View, distance: Float32Array, { origin, cell, side }: Grid): number {
  const { R, f, cx, cy } = camera;
  const from = positionOf(camera).map((v, k) => (v - origin[k]) / cell - 0.5);
  const a = (x - cx) / f;
  const b = (y - cy) / f;
  const dx = R[0] * a + R[3] * b + R[6];
  const dy = R[1] * a + R[4] * b + R[7];
  const dz = R[2] * a + R[5] * b + R[8];
  const middle = Math.hypot(from[0] - side / 2, from[1] - side / 2, from[2] - side / 2);
  const long = Math.hypot(dx, dy, dz);
  let before = 0;
  const step = 0.5 / long;
  for (let d = Math.max(0, middle - side) / long; d < (middle + side) / long; d += step) {
    const X = from[0] + dx * d;
    const Y = from[1] + dy * d;
    const Z = from[2] + dz * d;
    if (!(X >= 0 && Y >= 0 && Z >= 0 && X < side - 1 && Y < side - 1 && Z < side - 1)) { before = 0; continue; }
    const [i, j, k] = [X | 0, Y | 0, Z | 0];
    const [s, t, u] = [X - i, Y - j, Z - k];
    const o = (k * side + j) * side + i;
    const at = (n: number) => (distance[n] * (1 - s) + distance[n + 1] * s) * (1 - t) + (distance[n + side] * (1 - s) + distance[n + side + 1] * s) * t;
    const now = at(o) * (1 - u) + at(o + side * side) * u;
    if (now < 0) return (before > 0 ? d - step * (now / (now - before)) : d) * cell;
    before = now;
  }
  return 0;
}

const median = (list: number[]) => Float64Array.from(list).sort()[list.length >> 1];

/** What a guess says about a view of the same picture, whose lens distortion was taken out. `focal`, `width` and `height` are those of the picture. */
export function guessFor({ size, camera: { f, cx, cy } }: View, guess: WindowGuess, focal: number, width: number, height: number, { k1, k2 }: Lens): Guess {
  const { window, size: wide } = guess;
  const depth = new Float32Array(size * size);
  const long = focal / width;
  const pixel = (at: number) => at * wide - 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5 - cx) / f;
      const ny = (y + 0.5 - cy) / f;
      const r2 = nx * nx + ny * ny;
      const bent = long * (1 + k1 * r2 + k2 * r2 * r2);
      const u = pixel((0.5 + nx * bent - window.x) / window.size);
      const v = pixel((height / width / 2 + ny * bent - window.y) / window.size);
      if (!(u > -1 && v > -1 && u < wide && v < wide)) continue;
      const a = Math.max(0, Math.min(wide - 2, Math.floor(u)));
      const b = Math.max(0, Math.min(wide - 2, Math.floor(v)));
      const s = Math.max(0, Math.min(1, u - a));
      const t = Math.max(0, Math.min(1, v - b));
      const q = b * wide + a;
      depth[y * size + x] = (guess.depth[q] * (1 - s) + guess.depth[q + 1] * s) * (1 - t) + (guess.depth[q + wide] * (1 - s) + guess.depth[q + wide + 1] * s) * t;
    }
  }
  // The same lens, told in widths of this view.
  return { depth, lens: (guess.lens * window.size * f) / (long * size) };
}

/** The guesses as depths in our units. Those that do not fit give an empty picture. */
export function linedUp(guesses: (Guess | null)[], views: View[], edges: Float32Array[], distance: Float32Array, grid: Grid, reach: number): Float32Array[] {
  return guesses.map((guess, i) => (guess && lineUp(guess.depth, guess.lens, views[i], edges[i], distance, grid, reach)?.depth) ?? new Float32Array(views[i].size ** 2));
}

/** With fewer guesses than this share of the pictures, too much would hang on each. */
const MOST = 0.5;
/**
 * Guesses may disagree by this much more than what was measured. In twelve positions of real objects it was at most 0.95
 * times as much where guesses made a better shape, on plain, shiny and clear objects, and at least 1.38 times on all others.
 */
const MAY_DISAGREE = 1.2;

/** The guesses, if they agree with each other about as well as what was measured, or better. */
export function betterGuesses({ guesses, log }: Help, maps: DepthMap[], edges: Float32Array[], { centre, reach }: Place): (Guess | null)[] | null {
  if (guesses.filter((guess) => guess).length < MOST * maps.length) return null;
  const views = maps.map((m) => m.view);
  const near = guesses.map((guess, i) => {
    const { size, camera: { R, t, f } } = views[i];
    if (!guess) return new Float32Array(size * size);
    const { depth, lens } = guess;
    const middle = median(Array.from(depth.filter((d, q) => q % 5 === 0 && d > 0 && edges[i][q] < -2)));
    const away = R[6] * centre[0] + R[7] * centre[1] + R[8] * centre[2] + t[2];
    return depth.map((d) => (d > 0 && middle ? away * (1 + ((lens * size) / f) * (d / middle - 1)) : 0));
  });
  const measured = disagreement(maps.map((m) => m.depth), views, edges, reach, false);
  const guessed = disagreement(near, views, edges, reach, true);
  const better = guessed < measured * MAY_DISAGREE;
  log?.(`depths of other pictures differ by ${(100 * measured).toFixed(2)}% as measured, ${(100 * guessed).toFixed(2)}% as guessed: ${better ? 'guesses help' : 'no guesses'}`);
  return better ? guesses : null;
}
