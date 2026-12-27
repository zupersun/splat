import type { Vector } from '../splats.ts';
import { melt, within, type Shape } from './shape.ts';

const [GLAZE, CREAM, COFFEE]: [Vector, Vector, Vector] = [[0.1, 0.42, 0.52], [0.93, 0.89, 0.8], [0.24, 0.12, 0.06]];
const [RADIUS, WALL, TOP, BOTTOM, FULL] = [0.78, 0.085, 0.92, -0.92, 0.6];

/** A glazed mug with coffee in it. */
export const mug: Shape = {
  distance([x, y, z]) {
    const around = Math.hypot(x, z);
    // A wall that is as round on top as it is thick, on a bottom with a round edge.
    const wall = Math.hypot(around - (RADIUS - WALL / 2), Math.max(0, y - (TOP - WALL / 2), BOTTOM + WALL - y)) - WALL / 2;
    const base = within([around - RADIUS, y - (BOTTOM + 2 * WALL), BOTTOM - y], WALL);
    // The handle is a flattened ring that stands on the side.
    const ring = Math.hypot(Math.hypot((x - 0.8) / 0.92, y / 1.12) - 0.44, z * 0.8) - 0.088;
    // It ends in the wall.
    const handle = Math.max(ring, RADIUS - WALL / 2 - around);
    const coffee = Math.max(around - (RADIUS - WALL / 2), y - FULL, BOTTOM - y);
    return Math.min(melt(Math.min(wall, base), handle, 0.1), coffee);
  },
  colour([x, y, z]) {
    const around = Math.hypot(x, z);
    if (around < RADIUS - WALL + 0.004 && y < FULL + 0.004) return COFFEE;
    return (around < RADIUS - WALL / 2 && y > 0) || (around < RADIUS + 0.03 && y > TOP - 0.1) ? CREAM : GLAZE;
  },
};
