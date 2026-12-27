import type { Vector } from '../splats.ts';
import { egg, melt, type Shape } from './shape.ts';

const [YELLOW, ORANGE, BLACK]: [Vector, Vector, Vector] = [[0.98, 0.76, 0.06], [0.96, 0.38, 0.04], [0.03, 0.03, 0.035]];

const beak = ([x, y, z]: Vector) => {
  const upper = egg([x, y, z], [0, 0.45, 0.9], [0.24, 0.075, 0.27]);
  const lower = egg([x, y, z], [0, 0.35, 0.84], [0.17, 0.06, 0.2]);
  return melt(upper, lower, 0.03);
};
const eye = ([x, y, z]: Vector) => egg([Math.abs(x), y, z], [0.25, 0.66, 0.7], [0.075, 0.095, 0.07]);

/** A bath duck. */
export const duck: Shape = {
  distance([x, y, z]) {
    const side = Math.abs(x);
    let body = egg([x, y, z], [0, -0.45, -0.08], [0.82, 0.56, 0.98]);
    body = melt(body, egg([x, y, z], [0, -0.08, -0.98], [0.22, 0.2, 0.24]), 0.6);
    body = melt(body, egg([side, y, z], [0.72, -0.34, -0.2], [0.17, 0.26, 0.5]), 0.12);
    body = melt(body, egg([x, y, z], [0, 0.5, 0.3], [0.54, 0.53, 0.53]), 0.3);
    // It stands on a flat bottom.
    body = -melt(-body, y + 0.93, 0.08);
    return Math.min(body, melt(beak([x, y, z]), body + 0.012, 0.02), eye([x, y, z]));
  },
  colour(place) {
    if (eye(place) < 0.004) return BLACK;
    return beak(place) < 0.006 ? ORANGE : YELLOW;
  },
};
