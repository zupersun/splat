// Ends the object behind the last place that anyone filmed. When something was only
// filmed from one side, its outlines leave a deep wedge behind it, where nobody could
// see that there is nothing.

import type { Paint } from './paint';
import type { Place } from '../place';
import { pointsOn, type Points, type Solid } from '../surface/surface';
import { add, dot, length, normalize, percentile, positionOf, scale, subtract, type Motion, type Vec3 } from '../vec';

/**
 * How one-sided the cameras have to be: 0 when they are all around the object, 1 when all are at
 * the same place beside it. Along half a circle it is 0.64, and there the outlines close the back
 * well enough: cutting made a can flat and opened a mug. Along 100 degrees it is 0.88.
 */
const ONE_SIDED = 0.75;
/** So many cubes are left behind the last filmed place, or the far wall of a mug that was filmed from the front would be cut away. */
const WALL = 1.5;
/** This share of the filmed points may lie further back. Some at the rim of a picture are wrong. */
const STRAYS = 0.005;

/** Cuts off what is behind the filmed part, with a flat back. Changes `solid`. `finer` is how the points were made. */
export function endBehind(solid: Solid, points: Points, paint: Paint, cameras: Motion[], { centre, up }: Pick<Place, 'centre' | 'up'>, finer: number): { points: Points; paint: Paint } {
  const mean = scale(cameras.map((camera) => normalize(subtract(positionOf(camera), centre))).reduce(add, [0, 0, 0]), 1 / cameras.length);
  // From above it is one-sided too, but the side it stands on ends at the table.
  const level = subtract(mean, scale(up, dot(mean, up)));
  if (length(level) < ONE_SIDED) return { points, paint };
  const way = normalize(level);
  const front = Float32Array.from({ length: points.count }, (_, i) => points.at[i * 3] * way[0] + points.at[i * 3 + 1] * way[1] + points.at[i * 3 + 2] * way[2]);
  const { grid: { side, cell, origin }, distance } = solid;
  const end = percentile(front.filter((_, i) => paint.filmed[i]), STRAYS) - WALL * cell;
  for (let i = 0; i < distance.length; i++) {
    if (distance[i] >= 1) continue;
    const at: Vec3 = [origin[0] + ((i % side) + 0.5) * cell, origin[1] + ((Math.floor(i / side) % side) + 0.5) * cell, origin[2] + (Math.floor(i / side / side) + 0.5) * cell];
    // Only what is right beside the cut matters, so the scale does not.
    distance[i] = Math.max(distance[i], Math.min(1, (end - dot(at, way)) / cell / 4));
  }
  const step = cell / finer;
  const cut = pointsOn(solid, finer);
  const isBack = (i: number) => cut.at[i * 3] * way[0] + cut.at[i * 3 + 1] * way[1] + cut.at[i * 3 + 2] * way[2] < end + step;
  const [kept, back]: number[][] = [[], []];
  for (let i = 0; i < points.count; i++) if (front[i] >= end + step) kept.push(i);
  for (let i = 0; i < cut.count; i++) if (isBack(i)) back.push(i);
  const count = kept.length + back.length;
  const out = { points: { count, at: new Float32Array(count * 3), facing: new Float32Array(count * 3) }, paint: { colour: new Float32Array(count * 3), filmed: new Uint8Array(count), sure: paint.sure && new Float32Array(count) } };
  kept.forEach((i, n) => {
    for (let k = 0; k < 3; k++) {
      out.points.at[n * 3 + k] = points.at[i * 3 + k];
      out.points.facing[n * 3 + k] = points.facing[i * 3 + k];
      out.paint.colour[n * 3 + k] = paint.colour[i * 3 + k];
    }
    out.paint.filmed[n] = paint.filmed[i];
    if (paint.sure) out.paint.sure![n] = paint.sure[i];
  });
  back.forEach((i, m) => {
    for (let k = 0; k < 3; k++) {
      out.points.at[(kept.length + m) * 3 + k] = cut.at[i * 3 + k];
      out.points.facing[(kept.length + m) * 3 + k] = cut.facing[i * 3 + k];
    }
  });
  return out;
}
