import type { Vector } from '../splats.ts';
import { within, type Shape } from './shape.ts';

/** As on the real cube that this is modelled on: orange and red, yellow and white, blue and green, on the low and high side of each axis. */
const COLOURS: [Vector, Vector][] = [
  [[0.95, 0.34, 0.04], [0.8, 0.07, 0.11]],
  [[0.85, 0.87, 0.12], [0.93, 0.93, 0.89]],
  [[0.05, 0.43, 0.86], [0.05, 0.62, 0.2]],
];
const CORE: Vector = [0.05, 0.05, 0.055];

const PIECE = 2 / 3;
/** From a piece's middle to its side. The rest is the seam. */
const HALF = 0.3305;
/** How round its edges are, and the corners around the small holes: those of the middle piece, and of those next to it. */
const [EDGE, MIDDLE, INNER] = [0.05, 0.2, 0.15];

/** A solved puzzle cube from -1 to 1 whose pieces are coloured all through, without stickers. */
export const puzzleCube: Shape = {
  distance(place) {
    let nearest = Math.max(...place.map(Math.abs)) - 0.8;
    // Only the pieces next to it can be the nearest.
    const near = place.map((value) => {
      const at = Math.min(1, Math.max(-1, Math.round(value / PIECE)));
      const next = at + (value > at * PIECE ? 1 : -1);
      return Math.abs(next) > 1 ? [at] : [at, next];
    });
    for (const x of near[0]!) for (const y of near[1]!) for (const z of near[2]!) {
      // Rounding only makes a piece smaller, so its box says whether it can be nearer.
      const box = Math.max(Math.abs(place[0] - x * PIECE), Math.abs(place[1] - y * PIECE), Math.abs(place[2] - z * PIECE)) - HALF;
      if ((x || y || z) && box < nearest) nearest = Math.min(nearest, piece([x, y, z], place));
    }
    return nearest;
  },
  colour(place, out) {
    const at = place.map((value) => Math.min(1, Math.max(-1, Math.round(value / PIECE))));
    if (piece(at as Vector, place) > 0.004) return CORE;
    let best = -1;
    let most = -Infinity;
    for (let axis = 0; axis < 3; axis++) {
      if (!at[axis]) continue;
      // The side that it faces. In a seam, that of the nearest side.
      const faces = out[axis]! * at[axis]! > 0.3 ? out[axis]! * at[axis]! : place[axis]! * at[axis]! - 3;
      if (faces > most) [best, most] = [axis, faces];
    }
    return COLOURS[best]![at[best]! > 0 ? 1 : 0]!;
  },
};

function piece(at: Vector, place: Vector): number {
  const [x, y, z] = place.map((value, axis) => value - at[axis]! * PIECE) as Vector;
  const here: Vector = [x, y, z];
  const sides = here.map((value) => Math.abs(value) - HALF);
  const inner = at.filter((value) => !value).length;
  if (!inner) return within(sides, EDGE);
  // Seen from each of its coloured sides, the corners towards the middle of that side are round.
  const outer = [0, 1, 2].filter((axis) => at[axis]);
  const radius = inner === 2 ? MIDDLE : INNER;
  const rounded = outer.map((axis) => {
    const [b, c] = [(axis + 1) % 3, (axis + 2) % 3] as [number, number];
    const isRound = here[b]! * at[b]! <= 0 && here[c]! * at[c]! <= 0;
    return within([sides[b]!, sides[c]!], isRound ? radius : EDGE);
  });
  return within(outer.length === 1 ? [rounded[0]!, sides[outer[0]!]!] : rounded, EDGE);
}
