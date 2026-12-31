// A wrong object is worse than one with a side missing. Joining looks for the
// best way to put the positions together, and there is always a best one. Here
// is looked whether it is any good, once everything is lined up exactly.

import { judge, spread, type Middle, type Side } from './fit';
import { weigh } from './join';
import { eyeOf, hullOf, planesApart } from './planes';
import type { Shot } from './shot';
import { chain, STILL, undo, type Motion } from './vec';

/** Pictures of each position, spread evenly. */
const PICTURES = 14;
/**
 * Planes that touch the object may be this far apart between two positions, in
 * reaches, or this many times as far as within one of them when the outlines are
 * ragged. Right joins of 27 test scans and two real ones had at most 0.011, and
 * wrong ones at least 0.023, or 1.8 times as far when real.
 */
const APART = 0.02;
const RAGGED = 1.5;
/** Before they are lined up exactly, a few degrees off is no reason to doubt what the print told. */
const ROUGHLY = 0.05;
/** One position may stick out of the outlines and depths of another by this much, in reaches. Two that share little of a mug had up to 0.025 when right, and wrong ones that the outlines allowed 0.029 and more. */
const STICKS_OUT = 0.027;
/** Shape, colour and pattern together (see join.ts). Of 588 right pairs in 34 scans none had more than 22. */
const AT_ODDS = 30;

const eyesOf = (shots: Shot[]) => spread(shots.length, PICTURES).map((i) => eyeOf(shots[i].camera, STILL, hullOf(shots[i])));

/** Whether the outlines of two positions fit together, with the cameras as they are. */
export function outlinesAgree(a: Shot[], b: Shot[], middle: Middle, most = APART): boolean {
  const { apart, within } = outlinesApart(a, b, middle);
  return apart === null || apart < Math.max(most, RAGGED * within);
}
/** How far apart the planes that touch the object are between two positions, and at most within one of them. */
export function outlinesApart(a: Shot[], b: Shot[], middle: Middle): { apart: number | null; within: number } {
  const [p, q] = [eyesOf(a), eyesOf(b)];
  return { apart: planesApart(p, q, middle), within: Math.max(planesApart(p, p, middle) ?? 0, planesApart(q, q, middle) ?? 0) };
}
export const outlinesRoughlyAgree = (a: Shot[], b: Shot[], middle: Middle) => outlinesAgree(a, b, middle, ROUGHLY);

export const outlinesAllAgree = (positions: Shot[][], middle: Middle) => positions.every((a, i) => positions.slice(i + 1).every((b) => outlinesAgree(a, b, middle)));

/**
 * Number of the position that contradicts most of the others, counted in
 * pictures, or -1 when all go together. `positions` have their cameras as if the
 * object had never moved, and `motions` say the same for `sides`. For those of one
 * bunch their print told how they lie, which is a better proof than their colours.
 * Those that are `borrowed` have a shape made from each other's pictures (see
 * shapedFrom), so it cannot prove anything either, and only the outlines are left.
 */
export function oddOneOut(positions: Shot[][], sides: Side[], motions: Motion[], middle: Middle, bunches?: number[], borrowed?: boolean[]): number {
  const fit = (i: number, k: number) => {
    const together = bunches && bunches[i] === bunches[k];
    if (together && (borrowed?.[i] || borrowed?.[k])) return true;
    const motion = chain(undo(motions[i]), motions[k]);
    const verdict = judge(sides[i], sides[k], motion);
    return verdict.shape < STICKS_OUT && (together || weigh(verdict, motion, []).misfit < AT_ODDS);
  };
  const against = positions.map(() => 0);
  for (let i = 0; i < positions.length; i++) {
    for (let k = i + 1; k < positions.length; k++) {
      if (outlinesAgree(positions[i], positions[k], middle) && fit(i, k)) continue;
      against[i] += positions[k].length;
      against[k] += positions[i].length;
    }
  }
  const most = Math.max(...against);
  return most ? against.reduce((worst, count, i) => (count === most && (worst < 0 || positions[i].length < positions[worst].length) ? i : worst), -1) : -1;
}
