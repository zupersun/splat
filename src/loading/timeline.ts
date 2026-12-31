// The object builds itself, stands there for a while, takes itself apart and starts again.
// What happens when during the building is in draw.ts, which only has to know how far it is.

/** Seconds until the object is finished. */
export const BUILT = 3.9;
/** Seconds that it stands there finished, and that taking it apart takes. */
const STANDING = 3;
const UNDOING = 1.6;
const ROUND = BUILT + STANDING + UNDOING;

/** How often it has begun anew by then. */
export const roundAt = (time: number) => Math.floor(time / ROUND);

/** The moment in the same round when it had just been finished, from which it stands there for the whole while again. */
export const justBuilt = (time: number) => roundAt(time) * ROUND + BUILT;

/**
 * How far scrolling has built it, from 0 to `BUILT`. `top` and `height` are those of the part of the
 * page that it stands still in, and `screen` is the height of the screen, all in the page's pixels.
 */
export function builtByScroll(top: number, height: number, screen: number): number {
  // It begins while it is still coming up, or it would stop on an empty screen, and is finished a while before it leaves.
  const from = screen * 0.5;
  const to = -(height - screen) * 0.8;
  return BUILT * Math.min(1, Math.max(0, (from - top) / (from - to)));
}

/** How far the building is, from 0 to `BUILT`, by the seconds since the start. */
export function builtAt(time: number): number {
  const now = time % ROUND;
  if (now < BUILT) return now;
  const left = 1 - Math.max(0, now - BUILT - STANDING) / UNDOING;
  // It lets go slowly.
  return BUILT * (1 - (1 - left) ** 1.6);
}
