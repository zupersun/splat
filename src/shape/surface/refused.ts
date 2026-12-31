// Asks the pictures about every place where the smooth shape would change the surface. It fills holes that glare bored
// into a plain side, but by itself it would fill a plain cup as well. Over a real hollow the shading inside moves from
// picture to picture, on a side without print next to nothing does. Where the pictures do not nearly agree about what is
// on the new surface, it stays as the depths measured it.

import { frontsOf, patternOn, type Surface } from './agree';
import { boredInto } from './bored';
import type { DepthMap } from './depth';
import type { Grid } from '../grid';
import type { View } from '../shot';
import { pointsOn } from './surface';

/** Changes thinner than this many cubes are not asked about, and neither are those of fewer cubes. */
const THICK = 1.8;
const SMALLEST = 25;
/**
 * Pictures may differ this much about a filled place, in logarithms of brightness. They did by 0.010 to 0.025 over
 * holes that were none, in three scans of two white cases, and by 0.050 to 0.055 over the insides of two cups, in three scans.
 */
const NEARLY_AGREE = 0.035;
/** Cubes around a change that belong to it, and points to look at on each. */
const AROUND = 2;
const LOOKED_AT = 600;
/** What a point looks into is this many cubes ahead of it. */
const INTO = 1.5;

/**
 * Marks the cubes in which the change from `before` to `after` is refused. `inCube` is how much the distance changes from one
 * cube to the next. The pictures of a mirror never agree about what is on it, so there its depths are asked: `mirrored`.
 */
export function refused(before: Float32Array, after: Float32Array, views: View[], grid: Grid, inCube: number, mirrored?: { maps: DepthMap[]; reach: number }): Uint8Array {
  const out = new Uint8Array(before.length);
  const inCubes: Grid = { ...grid, origin: [-0.5, -0.5, -0.5], cell: 1 };
  const fills = changesIn(before, after, grid.side, THICK * inCube);
  if (fills.count) {
    const alike = () => {
      const surface = pointsOn({ grid: inCubes, distance: after }, 1);
      const fronts = frontsOf(surface, views, grid);
      return pointsBy(fills, surface, grid.side).map((points) => {
        const { differ, count } = patternOn(points, fronts, views, grid, Math.ceil(points.count / LOOKED_AT) || 1);
        return count > 0 && differ <= NEARLY_AGREE ** 2 * count;
      });
    };
    const bored = ({ maps, reach }: { maps: DepthMap[]; reach: number }) => {
      const whole = after.reduce((sum, v) => sum + (v < 0 ? 1 : 0), 0);
      const surface = pointsOn({ grid: inCubes, distance: before }, 1);
      // Its bottom and walls: from there one looks into the hole. Around it the object is often measured well.
      const ahead = surface.at.map((v, k) => v + INTO * surface.facing[k]);
      const looksIn = (i: number) => before[i] >= 0 && after[i] < 0;
      return boredInto(pointsBy(fills, surface, grid.side, ahead, looksIn), fills.sizes, whole, maps, grid, reach);
    };
    const agreed = mirrored ? bored(mirrored) : alike();
    fills.of.forEach((n, i) => {
      if (n && !agreed[n - 1]) out[i] = 1;
    });
  }
  // It may take away only what no pictures can be compared about, such as a leftover peak between two outlines.
  const cuts = changesIn(after, before, grid.side, THICK * inCube);
  if (cuts.count) {
    const surface = pointsOn({ grid: inCubes, distance: before }, 1);
    const fronts = frontsOf(surface, views, grid);
    const seen = pointsBy(cuts, surface, grid.side).map((points) => patternOn(points, fronts, views, grid, Math.ceil(points.count / LOOKED_AT) || 1).count > 0);
    cuts.of.forEach((n, i) => {
      if (n && seen[n - 1]) out[i] = 1;
    });
  }
  return out;
}

/** Which change a cube belongs to, counted from 1, and how many there are. */
interface Changes {
  of: Uint16Array;
  count: number;
  /** How many cubes each has. */
  sizes: number[];
}

/** Connected cubes that are empty in `empty` and full in `full`, by more than `thick`. */
function changesIn(empty: Float32Array, full: Float32Array, side: number, thick: number): Changes {
  const steps = [1, -1, side, -side, side * side, -side * side];
  const isChange = (i: number) => empty[i] >= 0 && full[i] < 0 && empty[i] - full[i] > thick;
  const known = new Uint8Array(empty.length);
  const of = new Uint16Array(empty.length);
  const all: number[][] = [];
  for (let start = 0; start < empty.length; start++) {
    if (known[start] || !isChange(start)) continue;
    const cubes = [start];
    known[start] = 1;
    // The list grows on the way.
    for (let n = 0; n < cubes.length; n++) {
      for (const step of steps) {
        const j = cubes[n] + step;
        if (known[j] !== 0 || !isChange(j)) continue;
        known[j] = 1;
        cubes.push(j);
      }
    }
    if (cubes.length < SMALLEST) continue;
    all.push(cubes);
    for (const i of cubes) of[i] = all.length;
  }
  all.forEach((cubes, n) => {
    for (const i of cubes) {
      for (let c = -AROUND; c <= AROUND; c++) for (let b = -AROUND; b <= AROUND; b++) for (let a = -AROUND; a <= AROUND; a++) of[i + (c * side + b) * side + a] ||= n + 1;
    }
  });
  return { of, count: all.length, sizes: all.map(({ length }) => length) };
}

/** The points of a surface that lie in each change, or by other places of theirs, `where`, and only in the cubes that count. */
function pointsBy({ of, count }: Changes, { count: points, at, facing }: Surface, side: number, where = at, counts: (i: number) => boolean = () => true): Surface[] {
  const lists = Array.from({ length: count }, (): number[] => []);
  for (let i = 0; i < points; i++) {
    const cube = (Math.round(where[i * 3 + 2]) * side + Math.round(where[i * 3 + 1])) * side + Math.round(where[i * 3]);
    if (counts(cube)) lists[of[cube] - 1]?.push(i);
  }
  return lists.map((list) => {
    const some = (from: Float32Array) => Float32Array.from({ length: list.length * 3 }, (_, k) => from[list[Math.floor(k / 3)] * 3 + (k % 3)]);
    return { count: list.length, at: some(at), facing: some(facing) };
  });
}
