// Tells whether the object was already filmed from here, by how the phone is
// held. Another picture of the same view costs the phone as much as any, and
// shows nothing new. The motion sensor knows at once, long before the picture
// itself is understood.

import { turnBetween, type Quaternion } from './motion';

/**
 * Pictures from less than this many degrees apart show the same. In two scans on an iPhone, 249 pictures were
 * 93 views by this. What the sensor said was mostly within 0.5 degrees of the cameras that the build found.
 */
const SAME_VIEW = 6;

/** `filmed` is how the phone was held for the pictures of the object as it lies now. */
export function isKnownView(turn: Quaternion | undefined, filmed: (Quaternion | undefined)[]): boolean {
  return turn !== undefined && filmed.some((other) => other && turnBetween(other, turn) < SAME_VIEW);
}
