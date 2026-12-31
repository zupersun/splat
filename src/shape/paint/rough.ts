// The object as a few points with colours, to show while the rest is still being built.

import type { Paint } from './paint';
import type { Points } from '../surface/surface';
import { turnToY } from './tiles';
import { dice, turn, type Vec3 } from '../vec';

export const ROUGH_POINTS = 2000;

/** Nine numbers for every point: where it is, which way is out, and its colour from 0 to 1. Turned as in the finished file, in another size and place. */
export interface RoughShape {
  points: Float32Array;
  up: Vec3;
}

export function roughOf({ points: { count, at, facing }, paint: { colour, filmed } }: { points: Pick<Points, 'count' | 'at' | 'facing'>; paint: Paint }, up: Vec3): RoughShape {
  const shown = Array.from({ length: count }, (_, i) => i).filter((i) => filmed[i]);
  const many = Math.min(shown.length, ROUGH_POINTS);
  const upright = turnToY(up);
  const random = dice(5);
  const points = new Float32Array(many * 9);
  const three = (list: Float32Array, i: number): Vec3 => [list[i * 3], list[i * 3 + 1], list[i * 3 + 2]];
  for (let k = 0; k < many; k++) {
    // Any one of its share of the points: every so manieth would lie in stripes.
    const i = shown[Math.floor(((k + random()) * shown.length) / many)];
    points.set([...turn(upright, three(at, i)), ...turn(upright, three(facing, i)), ...three(colour, i)], k * 9);
  }
  return { points, up: [0, 1, 0] };
}
