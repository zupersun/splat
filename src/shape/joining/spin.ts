// A round can or bottle has the same outline however it is turned around its
// axis, so lining up by outlines leaves that turn as joining found it, which
// can be several degrees off. Here the prints on it are compared at every
// small turn. All positions are settled together, because one that is wrong
// would pull the others along.

import { judge, nudge, waysToMove, type Middle, type Side } from './fit';
import { add, chain, cross, length, scale, solveSystem, STILL, undo, type Motion, type Vec3 } from '../vec';

/**
 * The outlines leave a turn open when they are less sure of it than this. Cans
 * had up to 2, teapots 1.5 to 6, boxes 13 and more. Nothing with a pattern is
 * harmed by looking, because it is right already and so stays.
 */
const UNSURE = 8;
/** Degrees that a position may be off, and the steps in which that is tried. */
const WIDE = 12;
const STEP = 1;
/** Only a clearly better turn, in degrees and in how alike the prints are, is believed. The outlines and details are more exact than this step. */
const WORTH_IT = 1;
const BETTER = 0.02;

/** Better `motions`, or null when there is nothing to improve. `sure` comes from lineUpOutlines. */
export function spinByPrint(sides: Side[], motions: Motion[], middle: Middle, sure: Float64Array): Motion[] | null {
  const ways = waysToMove(middle.up);
  const open = motions.map((_, k) => (k ? leastSure(sure, k - 1, motions.length - 1, ways.length) : null));
  const axis = open.find((way) => way);
  if (!axis) return null;
  // Turns the same way round for all of them.
  const around = open.map((way) => way && way.map((v) => v * (way.reduce((sum, w, i) => sum + w * axis[i], 0) < 0 ? -1 : 1)));
  const spun = (k: number, degrees: number): Motion => {
    const way = around[k];
    return way && degrees ? chain(nudge(STILL, middle, ways, way.map((v) => (v * degrees * Math.PI) / 180)), motions[k]) : motions[k];
  };
  // How alike two positions are depends only on how they are turned to each other, so each pair is measured once for all turns.
  const pairs: { i: number; k: number; alike: number[] }[] = [];
  const most = (2 * WIDE) / STEP;
  for (let i = 0; i < sides.length; i++) {
    for (let k = i + 1; k < sides.length; k++) {
      if (!around[i] && !around[k]) continue;
      const far = around[i] && around[k] ? most : most / 2;
      const alike = Array.from({ length: 2 * most + 1 }, (_, n) => {
        const turn = n - most;
        if (Math.abs(turn) > far) return 0;
        const r = around[k] ? chain(undo(motions[i]), spun(k, turn * STEP)) : chain(undo(spun(i, -turn * STEP)), motions[k]);
        return judge(sides[i], sides[k], r).alike;
      });
      pairs.push({ i, k, alike });
    }
  }
  const total = (turns: number[]) => pairs.reduce((sum, { i, k, alike }) => sum + alike[turns[k] - turns[i] + most], 0);
  const still = motions.map(() => 0);
  let best = { turns: still, alike: total(still) + BETTER };
  // Improving one after the other can end in a wrong turn that some of them agree on, so this starts from many.
  const free = around.flatMap((way, k) => (way ? [k] : []));
  for (const k of free) {
    for (let start = -most / 2; start <= most / 2; start += 2) {
      for (const together of [true, false]) {
        const turns = still.map((_, j) => (j === k || (together && around[j]) ? start : 0));
        let score = total(turns);
        for (let better = true; better; ) {
          better = false;
          for (const j of free) {
            const was = turns[j];
            let to = was;
            for (let t = -most / 2; t <= most / 2; t++) {
              turns[j] = t;
              const now = total(turns);
              if (now > score + 1e-9) [score, to, better] = [now, t, true];
            }
            turns[j] = to;
          }
        }
        if (score > best.alike) best = { turns, alike: score };
      }
    }
  }
  return best.turns.some((turn) => Math.abs(turn * STEP) > WORTH_IT) ? motions.map((_, k) => spun(k, best.turns[k] * STEP)) : null;
}

/** An axis, and a place on it. */
export interface Axis {
  way: Vec3;
  through: Vec3;
}

/** The axis around which the outlines say least about how the object is turned, or null when they are sure of every turn. */
export function openAxis(sure: Float64Array, positions: number, { centre, reach, up }: Middle): Axis | null {
  const ways = waysToMove(up);
  for (let k = 0; k + 1 < positions; k++) {
    const open = leastSure(sure, k, positions - 1, ways.length);
    if (!open) continue;
    const [turned, slid] = [true, false].map((kind) => ways.reduce<Vec3>((sum, { turns, axis }, i) => (turns === kind ? add(sum, scale(axis, open[i])) : sum), [0, 0, 0]));
    // The middle slides while it turns, when the axis does not run through it.
    const speed = length(turned);
    const way = scale(turned, 1 / speed);
    return { way, through: add(centre, scale(cross(way, slid), reach / speed)) };
  }
  return null;
}

/** The way to move position k that the outlines say least about, or null when they are sure of all. */
function leastSure(sure: Float64Array, k: number, positions: number, ways: number): number[] | null {
  const block = new Float64Array(ways * ways);
  for (let a = 0; a < ways; a++) {
    for (let b = 0; b < ways; b++) block[a * ways + b] = sure[(k * ways + a) * positions * ways + k * ways + b] + (a === b ? 1e-6 : 0);
  }
  // Solving over and over leaves the direction with the smallest eigenvalue.
  let way: number[] = Array.from({ length: ways }, (_, i) => 1 / (i + 2));
  let size = 1;
  for (let round = 0; round < 30; round++) {
    const next = Array.from(solveSystem(block.slice(), Float64Array.from(way)));
    size = Math.hypot(...next);
    way = next.map((v) => v / size);
  }
  // Only turns: when a slide is open, there are too few outlines to say anything.
  return 1 / size < UNSURE && Math.hypot(way[0], way[1], way[2]) > 0.9 ? way : null;
}
