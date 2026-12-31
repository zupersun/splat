// The solver can place a picture tens of degrees off without noticing. The
// phone's motion sensor saw how the phone was really turned between one
// picture and the next, so the two are compared here.

import type { Quaternion } from '../../capture/motion';
import { degreesApart, multiply, type Mat3, type Motion } from '../vec';

/** Compared with this many pictures before and after. Over longer times the sensor drifts. */
const NEARBY = 6;
/** The picture arrives a little after the reading, during which the phone turns. */
const TOLERANCE_DEGREES = 5;
const MIN_READINGS = 0.5;

/**
 * From camera axes (right, down, forward) to phone axes (right, up, towards the
 * person), for each way the picture can be turned relative to the phone.
 */
const MOUNTINGS: Mat3[] = [
  [1, 0, 0, 0, -1, 0, 0, 0, -1],
  [0, 1, 0, 1, 0, 0, 0, 0, -1],
  [-1, 0, 0, 0, 1, 0, 0, 0, -1],
  [0, -1, 0, -1, 0, 0, 0, 0, -1],
];

/**
 * Which cameras, given in filming order, turned the way the sensor says. Null
 * when the sensor recorded too little to tell. `stretches` numbers the parts
 * between pauses, because the phone may count from a new zero after each.
 */
export function turnedAsFelt(cameras: Pick<Motion, 'R'>[], turns: (Quaternion | undefined)[], stretches: number[] = []): boolean[] | null {
  if (turns.filter(Boolean).length < Math.max(1, cameras.length * MIN_READINGS)) return null;
  let best: { agreeing: number; trusted: boolean[] } = { agreeing: -1, trusted: [] };
  for (const mounting of MOUNTINGS) {
    // How the solver's world is turned relative to the sensor's, according to each camera.
    const worlds = cameras.map(({ R }, i) => (turns[i] ? multiply(multiply(toMatrix(turns[i]), mounting), R) : null));
    const trusted = worlds.map((world, i) => {
      const near = worlds.filter((w, j) => w && j !== i && Math.abs(j - i) <= NEARBY && stretches[j] === stretches[i]) as Mat3[];
      // Without a reading there is nothing against it.
      return !world || near.length === 0 || near.filter((w) => degreesApart(w, world) <= TOLERANCE_DEGREES).length * 2 >= near.length;
    });
    const agreeing = trusted.filter(Boolean).length;
    if (agreeing > best.agreeing) best = { agreeing, trusted };
  }
  return best.trusted;
}

function toMatrix([x, y, z, w]: Quaternion): Mat3 {
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
}
