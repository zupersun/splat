// For what outlines leave open, above all how a round can or bottle is turned.
// A detail that shows in pictures of two positions has to lie where both
// cameras say. But some details only look alike, so each counts for how likely
// it is to be the same spot.

import { lookAlikes } from '../cameras/features';
import { nudge, spread, waysToMove, type Middle } from './fit';
import { lineBetween, offLine } from '../positions/positions';
import type { Shot } from '../shot';
import { chain, dot, length, move, normalize, positionOf, solveSystem, STILL, subtract, type Motion, type Vec3 } from '../vec';

/** Pictures of each position, and how many of another position each is compared with at least. */
const PICTURES = 14;
const PARTNERS = 8;
/** Degrees between two cameras. Closer together, their lines say nothing; further apart, no detail looks the same. */
const NEAREST = 6;
const FURTHEST = 45;
/** How far from its line a true match may lie, round by round, in reaches. */
const EXPECTED = [0.1, 0.1, 0.07, 0.07, 0.05, 0.05, 0.03, 0.03, 0.02, 0.02, 0.013, 0.013, 0.008, 0.008, 0.005, 0.005, 0.005, 0.005, 0.005];
/** The share of matches taken to be true at first. */
const TRUE_AT_FIRST = 0.3;
/** Chance matches lie anywhere on the object: so many of them for every reach of distance. */
const BY_CHANCE = 0.7;
/** The join is already about this close, in reaches and radians, and that counts for as much as so many matches. */
const CLOSE = 0.02;
const WORTH = 3;
/** Outlines that agree place an object more exactly than details do, so where they have a say it counts for much more. */
const OUTLINES = 1e5;

/** Look-alikes in one picture of position i and one of position k, as directions from their cameras. */
interface Matches {
  i: number;
  k: number;
  p: Shot;
  q: Shot;
  inP: Vec3[];
  inQ: Vec3[];
  /** Turns an angle into a distance on the object, in reaches. */
  far: number;
}

/** For every position, the motion to apply to the object before its cameras look at it. The first stays put. `sure` says what the outlines already settled. */
export function lineUpDetails(positions: Shot[][], middle: Middle, sure: Float64Array): Motion[] {
  const all = matchesBetween(positions, middle);
  const ways = waysToMove(middle.up);
  const n = (positions.length - 1) * ways.length;
  const H = 1e-4;
  const total = new Float64Array(n);
  /** For every two positions, the share of their matches that is true. */
  const share = new Map<string, number>();
  let motions = positions.map(() => STILL);
  if (!all.length) return motions;
  for (const expected of EXPECTED) {
    const [A, g] = [new Float64Array(n * n), new Float64Array(n)];
    const counts = new Map<string, { likely: number; all: number }>();
    for (const { i, k, p, q, inP, inQ, far } of all) {
      const pair = `${i}-${k}`;
      const yes = share.get(pair) ?? TRUE_AT_FIRST;
      const count = counts.get(pair) ?? { likely: 0, all: 0 };
      counts.set(pair, count);
      const line = (a: Motion, b: Motion) => lineBetween(chain(p.camera, a), chain(q.camera, b));
      const now = line(motions[i], motions[k]);
      // What a small step of either position does to the lines.
      const steps = ways.flatMap((_, w) => {
        const by = ways.map((_, j) => (j === w ? H : 0));
        const second = { at: (k - 1) * ways.length + w, line: line(motions[i], nudge(motions[k], middle, ways, by)) };
        return i ? [{ at: (i - 1) * ways.length + w, line: line(nudge(motions[i], middle, ways, by), motions[k]) }, second] : [second];
      });
      for (let j = 0; j < inP.length; j++) {
        const off = offLine(now, inP[j], inQ[j]) * far;
        const same = (yes * Math.exp(-((off / expected) ** 2) / 2)) / (expected * Math.sqrt(2 * Math.PI));
        const likely = same / (same + (1 - yes) * BY_CHANCE);
        count.all++;
        count.likely += likely;
        if (likely < 1e-3) continue;
        const weight = likely / expected ** 2;
        const slopes = steps.map((step) => (offLine(step.line, inP[j], inQ[j]) * far - off) / H);
        for (let a = 0; a < steps.length; a++) {
          g[steps[a].at] -= weight * slopes[a] * off;
          for (let b = 0; b < steps.length; b++) A[steps[a].at * n + steps[b].at] += weight * slopes[a] * slopes[b];
        }
      }
    }
    for (const [pair, { likely, all }] of counts) share.set(pair, likely / all);
    for (let a = 0; a < n; a++) {
      A[a * n + a] += WORTH / CLOSE ** 2;
      g[a] -= (WORTH / CLOSE ** 2) * total[a];
      for (let b = 0; b < n; b++) {
        A[a * n + b] += OUTLINES * sure[a * n + b];
        g[a] -= OUTLINES * sure[a * n + b] * total[b];
      }
    }
    const by = solveSystem(A, g).map((v) => Math.max(-0.05, Math.min(0.05, v)));
    by.forEach((v, a) => { total[a] += v; });
    motions = motions.map((motion, k) => (k ? nudge(motion, middle, ways, by, (k - 1) * ways.length) : motion));
  }
  return motions;
}

function matchesBetween(positions: Shot[][], { centre, reach }: Middle): Matches[] {
  const some = positions.map((shots) => spread(shots.length, PICTURES).map((i) => ({ shot: shots[i], from: normalize(subtract(positionOf(shots[i].camera), centre)) })));
  const out: Matches[] = [];
  for (let i = 0; i < some.length; i++) {
    for (let k = i + 1; k < some.length; k++) {
      const pairs = some[i]
        .flatMap((p) => some[k].map((q) => ({ p: p.shot, q: q.shot, degrees: (Math.acos(Math.max(-1, Math.min(1, dot(p.from, q.from)))) * 180) / Math.PI })))
        .filter(({ degrees }) => degrees > NEAREST && degrees < FURTHEST)
        .sort((a, b) => a.degrees - b.degrees);
      const partners = new Map<Shot, number>();
      const count = (shot: Shot) => partners.get(shot) ?? 0;
      for (const { p, q } of pairs) {
        if (count(p) >= PARTNERS && count(q) >= PARTNERS) continue;
        partners.set(p, count(p) + 1).set(q, count(q) + 1);
        const found = lookAlikes(p.features, q.features);
        if (found.length) out.push({ i, k, p, q, inP: found.map(({ a }) => p.rays[a]), inQ: found.map(({ b }) => q.rays[b]), far: length(move(q.camera, centre)) / reach });
      }
    }
  }
  return out;
}
