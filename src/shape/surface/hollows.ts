// Tells real hollows, such as the inside of a cup, from holes that wrong depths
// bored. A highlight on something shiny and round moves from picture to picture just
// as something behind the surface would, so its depth is wrong and still looks sure.
// But when a lid is laid over a real hollow, the pictures disagree about what is on
// that lid, because its rim and its walls shift. Over a bored hole they agree, because
// the lid is where the surface really is.

import { frontsOf, patternOn, type Surface } from './agree';
import type { Grid } from '../grid';
import type { View } from '../shot';
import { pointsOn } from './surface';
import type { Vec3 } from '../vec';

/** A hollow is empty this many cubes inside of what the outlines allow. Ironing takes care of anything less. */
const DEEP = 1.8;
/**
 * Fewer cubes than this are too few to look at, and more are no hole that depth bored. In
 * the test scans the largest of those had 6,000, and the inside of a mug at least 42,000.
 */
const SMALLEST = 25;
const LARGEST = 12_000;
/**
 * Pictures may disagree about a lid by this share of all pattern on it. Over bored holes under print
 * they did by up to 0.22, and over real hollows by 0.32 to 0.88.
 */
const SHARE = 0.3;
/**
 * On something nearly plain the pattern is mostly noise, and the share says nothing. There the
 * difference itself has to be this small, in logarithms of brightness (0.058 over the inside of a plain
 * mug, 0.08 to 0.35 over other real hollows), and the hole on average this many cubes deep. A
 * shallow one may be real: the recessed top of a can averages 0.8 to 1.4, a hole in a teapot 2.4.
 */
const NEARLY_NOTHING = 0.05;
const DEEP_ENOUGH = 2;
/**
 * A shallow one was bored if the share is not much too large and the difference smaller still. Four scans of a glossy
 * lid had 0.33 to 0.38 and 0.018 to 0.019 over dents that were none. Neither number is enough by itself: over the top of
 * a can they were 0.37 and 0.048, or 0.69 and 0.035, and over what is left open in a plain cup at least 0.49 and 0.010.
 */
const SOME_SHARE = 0.43;
const HARDLY_ANYTHING = 0.026;
/** Points to look at on each lid. */
const LOOKED_AT = 300;
/** A lid is as round as the surface up to this many cubes around the hollow, seen from this many sides. */
const AROUND = 6;
const SIDES = 150;
/** It overlaps the rim by this many cubes. */
const RIM = 3;

/** New distances for the cubes of every hole that is not a real hollow. `inCube` is how much the distance changes from one cube to the next. */
export function lidsOn(distance: Float32Array, limit: Float32Array, views: View[], grid: Grid, inCube: number): Map<number, number> {
  const { side } = grid;
  const out = new Map<number, number>();
  const holes = hollowsIn(distance, limit, side, -DEEP * inCube);
  if (!holes.length) return out;
  // Points are counted in cubes from the middle of the first one.
  const inCubes: Grid = { ...grid, origin: [-0.5, -0.5, -0.5], cell: 1 };
  const surface = pointsOn({ grid: inCubes, distance }, 1);
  const closed = distance.slice();
  /** Which lid each cube belongs to, counted from 1. */
  const lidOf = new Uint16Array(distance.length);
  const lids = holes.map((hole, n) => {
    const facets = facetsOf(surface, widened(hole, side, AROUND), side);
    const lid = new Map<number, number>();
    for (const i of widened(hole, side, RIM)) {
      const at = Math.max(limit[i], outside(facets, i, side) * inCube);
      if (distance[i] < 0 || at >= 0) continue;
      lid.set(i, at);
      closed[i] = Math.min(closed[i], at);
      lidOf[i] = n + 1;
    }
    return lid;
  });
  const cover = pointsOn({ grid: inCubes, distance: closed }, 1);
  const fronts = frontsOf(cover, views, grid);
  const points: number[][] = lids.map(() => []);
  for (let i = 0; i < cover.count; i++) points[lidOf[cubeAt(cover, i, side)] - 1]?.push(i);
  lids.forEach((lid, n) => {
    const { differ, all, count } = patternOn(pick(cover, points[n]), fronts, views, grid, Math.ceil(points[n].length / LOOKED_AT) || 1);
    const bored =
      differ <= SHARE * all ||
      (differ <= NEARLY_NOTHING ** 2 * count && depthOf(lid, distance) > DEEP_ENOUGH * inCube) ||
      (differ <= SOME_SHARE * all && differ <= HARDLY_ANYTHING ** 2 * count);
    if (bored) lid.forEach((at, i) => out.set(i, Math.min(at, out.get(i) ?? 1)));
  });
  return out;
}

/** How deep a lid lies over what is empty now, on average. */
function depthOf(lid: Map<number, number>, distance: Float32Array): number {
  let sum = 0;
  let count = 0;
  lid.forEach((at, i) => {
    if (distance[i] < 0) return;
    sum -= at;
    count++;
  });
  return count ? sum / count : 0;
}

/** The cubes of every hollow: empty, though well inside the outlines. */
function hollowsIn(distance: Float32Array, limit: Float32Array, side: number, deep: number): number[][] {
  const layer = side * side;
  const known = new Uint8Array(distance.length);
  const found: number[][] = [];
  for (let start = 0; start < distance.length; start++) {
    if (known[start] || limit[start] >= deep || distance[start] < 0) continue;
    const cubes = [start];
    known[start] = 1;
    // The list grows on the way.
    for (let n = 0; n < cubes.length; n++) {
      for (let k = 0; k < 6; k++) {
        const step = k < 2 ? 1 : k < 4 ? side : layer;
        const j = cubes[n] + (k % 2 ? -step : step);
        if (known[j] || !(limit[j] < deep) || distance[j] < 0) continue;
        known[j] = 1;
        cubes.push(j);
      }
    }
    if (cubes.length >= SMALLEST && cubes.length <= LARGEST) found.push(cubes);
  }
  return found;
}

/** The cubes and all others up to `more` away along each axis. */
function widened(cubes: number[], side: number, more: number): Set<number> {
  let all = new Set(cubes);
  for (const step of [1, side, side * side]) {
    const next = new Set<number>();
    for (const i of all) for (let k = -more; k <= more; k++) next.add(i + k * step);
    all = next;
  }
  return all;
}

interface Facet {
  way: Vec3;
  /** How far the surface reaches that way. */
  reach: number;
}

/** What wraps the surface in some cubes tightly, without following it inwards. */
function facetsOf(surface: Surface, cubes: Set<number>, side: number): Facet[] {
  const { count, at } = surface;
  const facets = Array.from({ length: SIDES }, (_, i): Facet => {
    // Spread evenly over a ball.
    const y = 1 - (2 * i + 1) / SIDES;
    const r = Math.sqrt(1 - y * y);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    return { way: [Math.cos(a) * r, y, Math.sin(a) * r], reach: -Infinity };
  });
  for (let i = 0; i < count; i++) {
    if (!cubes.has(cubeAt(surface, i, side))) continue;
    for (const facet of facets) facet.reach = Math.max(facet.reach, at[i * 3] * facet.way[0] + at[i * 3 + 1] * facet.way[1] + at[i * 3 + 2] * facet.way[2]);
  }
  return facets;
}

/** How many cubes a cube lies outside of the facets. Below zero inside. */
function outside(facets: Facet[], i: number, side: number): number {
  const x = i % side;
  const y = Math.floor(i / side) % side;
  const z = Math.floor(i / side / side);
  let most = -Infinity;
  for (const facet of facets) most = Math.max(most, x * facet.way[0] + y * facet.way[1] + z * facet.way[2] - facet.reach);
  return most;
}

/** The cube that a point is nearest to the middle of. */
const cubeAt = ({ at }: Surface, i: number, side: number) => (Math.round(at[i * 3 + 2]) * side + Math.round(at[i * 3 + 1])) * side + Math.round(at[i * 3]);

function pick({ at, facing }: Surface, points: number[]): Surface {
  const some = (from: Float32Array) => Float32Array.from({ length: points.length * 3 }, (_, k) => from[points[Math.floor(k / 3)] * 3 + (k % 3)]);
  return { count: points.length, at: some(at), facing: some(facing) };
}
