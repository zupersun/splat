// Why an object came out less well than it could have, if that lies in how it
// was filmed, so that the page can say what to do differently next time.

import type { Stay } from '../shape/makeObject';
import type { Missing } from './missing';

/**
 * `still`: it was moved again and again before the phone had gone around it.
 * `around`: after it was turned over, the phone did not go around it far enough.
 * `under`: its underside was never shown. `again`: a side was filmed and does
 * not fit, and nobody knows why, so nobody is to blame.
 */
export type Advice = 'still' | 'around' | 'under' | 'again';

/**
 * A guess. After it was turned over, a chrome case filmed from 83 degrees around is still left out now
 * and then, and a cube from 86 is not. Nobody has filmed chrome from further around yet. Only what was left out is held against the person.
 */
const HALF_ROUND = 180;
/** Turned over once or twice, an object lies in two or three ways. Of 222 builds of films in which it was done like that none had more. */
const OFTEN = 4;

export function adviceFor(stays: Stay[], missing: Missing): Advice | null {
  const short = stays.filter(({ around }) => around < HALF_ROUND);
  const isShort = short.some(({ isUsed }) => !isUsed);
  if (!missing && !isShort) return null;
  if (stays.length >= OFTEN && short.length > stays.length / 2) return 'still';
  if (isShort) return 'around';
  return missing === 'side' ? 'again' : 'under';
}
