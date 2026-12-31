// The last touch to a join, from outlines alone. A plane through two cameras
// that just touches the object must touch its outline in both of their
// pictures. That needs no pattern, so it works on plain and shiny things. It
// needs no surface either: one made from badly joined pictures would confirm
// their mistakes. It cannot tell how a round thing is turned, see details.ts.

import { nudge, spread, waysToMove, type Middle } from './fit';
import { eyeOf, hullOf, planesOff } from '../positions/planes';
import type { Shot } from '../shot';
import { dot, solveSystem, STILL, type Motion } from '../vec';

/** Pictures of each position, spread evenly. */
const PICTURES = 14;
/** How far off the planes usually are, round by round, in reaches. Far more than that is likely a wrong outline. */
const USUAL = [0.1, 0.1, 0.07, 0.05, 0.03, 0.02, 0.015, 0.01, 0.01, 0.007, 0.007, 0.007, 0.007, 0.007, 0.007];
/** Holds the object where joining put it, in ways that outlines say nothing about. More than this also holds back teapots. */
const HOLD = 3e-5;
/** Likewise for what is known to stand upright: it only turns and slides on the table. */
const FIRM = 100;
const LARGEST_STEP = 0.05;

export interface LinedUp {
  /** For every position, the motion to apply to the object before its cameras look at it. The first stays put. */
  motions: Motion[];
  /** How sure the outlines are of each way to move, as the matrix of a least-squares fit. */
  sure: Float64Array;
}

/** Positions that are `upright` stand on the table just like the first one. */
export function lineUpOutlines(positions: Shot[][], middle: Middle, upright: boolean[] = []): LinedUp {
  const looks = positions.map((shots) => spread(shots.length, PICTURES).map((i) => ({ camera: shots[i].camera, hull: hullOf(shots[i]) })));
  const ways = waysToMove(middle.up);
  const n = (positions.length - 1) * ways.length;
  const isLevel = ways.map(({ turns, axis }) => (Math.abs(dot(axis, middle.up)) > 0.5) === turns);
  const hold = Array.from({ length: n }, (_, a) => (upright[Math.floor(a / ways.length) + 1] && !isLevel[a % ways.length] ? FIRM : HOLD));
  const H = 1e-4;
  const total = new Float64Array(n);
  let motions = positions.map(() => STILL);
  let sure = new Float64Array(n * n);
  const eyes = (k: number, motion: Motion) => looks[k].map(({ camera, hull }) => eyeOf(camera, motion, hull));
  for (const usual of USUAL) {
    const [A, g] = [new Float64Array(n * n), new Float64Array(n)];
    let weight = 0;
    const now = motions.map((motion, k) => eyes(k, motion));
    const stepped = motions.map((motion, k) => (k ? ways.map((_, w) => eyes(k, nudge(motion, middle, ways, ways.map((_, j) => (j === w ? H : 0))))) : []));
    for (let i = 0; i < positions.length; i++) {
      for (let k = i + 1; k < positions.length; k++) {
        for (let a = 0; a < now[i].length; a++) {
          for (let b = 0; b < now[k].length; b++) {
            const off = planesOff(now[i][a], now[k][b], middle);
            if (!off) continue;
            const steps = [
              ...stepped[i].map((moved, w) => ({ at: (i - 1) * ways.length + w, off: planesOff(moved[a], now[k][b], middle) ?? off })),
              ...stepped[k].map((moved, w) => ({ at: (k - 1) * ways.length + w, off: planesOff(now[i][a], moved[b], middle) ?? off })),
            ];
            for (const side of [0, 1]) {
              const miss = off[side];
              if (miss === null) continue;
              const w = 1 / (1 + (miss / usual) ** 2) ** 2;
              weight += w;
              const slopes = steps.map((step) => ((step.off[side] ?? miss) - miss) / H);
              for (let p = 0; p < steps.length; p++) {
                g[steps[p].at] -= w * slopes[p] * miss;
                for (let q = 0; q < steps.length; q++) A[steps[p].at * n + steps[q].at] += w * slopes[p] * slopes[q];
              }
            }
          }
        }
      }
    }
    if (!weight) break;
    sure = A.slice();
    for (let a = 0; a < n; a++) {
      A[a * n + a] += weight * hold[a];
      g[a] -= weight * hold[a] * total[a];
    }
    const by = solveSystem(A, g).map((v) => Math.max(-LARGEST_STEP, Math.min(LARGEST_STEP, v)));
    by.forEach((v, a) => { total[a] += v; });
    motions = motions.map((motion, k) => (k ? nudge(motion, middle, ways, by, (k - 1) * ways.length) : motion));
  }
  return { motions, sure };
}
