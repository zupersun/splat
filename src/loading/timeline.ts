// The object builds itself, stands there for a while, takes itself apart and starts again.
// What happens when during the building is in draw.ts, which only has to know how far it is.

/** Seconds until the object is finished. */
export const BUILT = 3.9;
/** Seconds that it stands there finished, and that taking it apart takes. */
const STANDING = 6;
const UNDOING = 1.6;
const ROUND = BUILT + STANDING + UNDOING;

/** How often it has begun anew by then. */
export const roundAt = (time: number) => Math.floor(time / ROUND);

/** How far the building is, from 0 to `BUILT`, by the seconds since the start. */
export function builtAt(time: number): number {
  const now = time % ROUND;
  if (now < BUILT) return now;
  const left = 1 - Math.max(0, now - BUILT - STANDING) / UNDOING;
  // It lets go slowly.
  return BUILT * (1 - (1 - left) ** 1.6);
}
