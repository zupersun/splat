import type { Vector } from '../splats.ts';
import { both, melt, within, type Shape } from './shape.ts';

export const SILVER: Vector = [0.97, 0.96, 0.94];
export const LINE: Vector = [0.05, 0.05, 0.055];

/** Half its length and depth, and how high the lip along the edge of each half is. */
export const [LONG, DEEP, LIP] = [1.5, 0.64, 0.12];
/** How high the ridge of each half is, compared to the planes below. */
const HIGH = 0.86;
/** The front curves in and the back curves out. */
export const BENT = 0.07;
/** Half the dark line between the two halves: just room for one row of splats. */
export const GAP = 0.0106;
/** The hinge at the back: half its length, how thick it is, and how long its links are. */
const [HINGE, ROD, LINK] = [0.78, 0.022, 0.13];

/** How far the front is away there, without the bend. */
export const unbent = (x: number, z: number) => z - BENT * (x * x - 0.9);
/** Its outline from above. */
export const outlineAt = (x: number, w: number) => within([Math.abs(x) - LONG, Math.abs(w) - DEEP], 0.13);

/**
 * One half, solid. Top and bottom are the same: a long slope up from the front to a ridge, and round
 * to the back, with slanted ends and a scoop like a half moon. `up` is how far it is from the line
 * between them. `edge` is how round the rim of the scoop is, `crease` how softly all runs out into the lip.
 */
export function halfAt(x: number, up: number, w: number, edge = 0.035, crease = 0.03): number {
  const outline = outlineAt(x, w);
  let half = both(bodyAt(x, up, w, edge), outline + 0.012, 0.05);
  half = melt(half, within([outline, up - LIP, -up], 0.045), crease);
  return both(half, -up, 0.03);
}

/** The same without its lip, and going on below the line. */
export function bodyAt(x: number, up: number, w: number, edge: number): number {
  const y = up / HIGH;
  const front = 0.625 * w + 0.781 * y - 0.534;
  const top = -0.42 * w + 0.907 * y - 0.711;
  const back = -0.985 * w + 0.17 * y - 0.639;
  // The ends are very slightly hollow.
  const hollow = 0.03 * Math.max(0, 1 - (w / 0.6) ** 2 - ((y - 0.3) / 0.4) ** 2);
  const end = 0.88 * Math.abs(x) + 0.475 * y - 1.363 + hollow;
  // The rim of the scoop is an arc from one front corner over the middle to the other.
  const along = Math.max(0, -0.781 * (w - 0.6) + 0.625 * (y - 0.2));
  const scoop = 0.2 * (1 - (x / 1.4) ** 2 - (along / 0.8) ** 2) * (0.22 + 1.1 * along);
  return both(both(both(both(front, top, 0.3), back, 0.42), end, Math.max(0.06, edge)), front + scoop, edge) * (0.5 + HIGH / 2);
}

/** The rod of the hinge, and the lines between its links. */
export const rodAt = (x: number, up: number, w: number) => Math.max(Math.hypot(w + DEEP + 0.004, up) - ROD, Math.abs(x) - HINGE);
export const betweenLinks = (x: number) => Math.abs(((Math.abs(x) + LINK / 2) % LINK) - LINK / 2) < GAP;

/** A chrome spectacle case. */
export const glassesCase: Shape = {
  metal: 1,
  distance([x, y, z]) {
    const w = unbent(x, z);
    // Both halves at once, since they are mirror images.
    return Math.min(halfAt(x, Math.abs(y), w), rodAt(x, y, w));
  },
  colour([x, y, z]) {
    const behind = Math.hypot(unbent(x, z) + DEEP, y) < 0.045 && Math.abs(x) < HINGE;
    if (!behind) return Math.abs(y) < GAP ? LINE : SILVER;
    return betweenLinks(x) ? LINE : SILVER;
  },
};
