import { rotate, type Quaternion } from './spin';
import { EYE, FIELDS, STRAY, TURN, type Vector } from './splats';

/** How near a splat's middle has to be to the finger. They lie closer together than this. */
const NEAR = 0.1;

/**
 * The part of the object that is seen at a place on the screen, or nothing beside it. Both
 * are in the object's units, but what comes back turns with the object.
 */
export function partUnder(splats: Float32Array, rotation: Quaternion, x: number, y: number): Vector | null {
  let best: Vector | null = null;
  let highest = -Infinity;
  for (let at = 0; at < splats.length; at += FIELDS) {
    if (splats[at + TURN] === STRAY) continue;
    const place: Vector = [splats[at]!, splats[at + 1]!, splats[at + 2]!];
    const seen = rotate(rotation, place);
    const larger = EYE / (EYE - seen[2]);
    const gap = Math.hypot(seen[0] * larger - x, seen[1] * larger - y);
    // On the side in front, and there right under the finger: on a slanted side the
    // frontmost alone would be off to one end.
    const rank = seen[2] - 4 * gap;
    if (gap > NEAR || rank <= highest) continue;
    highest = rank;
    best = place;
  }
  return best;
}
