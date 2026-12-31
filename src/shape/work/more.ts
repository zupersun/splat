// When the person films more of an object that is finished, its cameras are
// known and only the new pictures need one. That is right as long as the room
// stayed as it was. If it did not, few of the new pictures find a place in it,
// and then the build begins anew.

import type { SolvedPicture } from '../cameras/cameras';
import type { Before } from './pictureWork';

/** Share of the new pictures that must find a place. When the room alone places that many of a whole scan, it is right as well. */
const NEARLY_ALL = 0.9;

/** Which of so many pictures to look at: those that the finished build used, and all new ones. */
export const withNew = ({ used, pictures }: Before, count: number): Set<number> =>
  new Set(Array.from({ length: count }, (_, i) => i).filter((i) => i >= pictures || used.has(i)));

/** Whether the new ones went well with the old. `read` are the pictures that could be read. */
export function newFit({ pictures, solved }: Before, read: number[], cameras: SolvedPicture[]): boolean {
  const placed = new Set(cameras.map(({ picture }) => picture));
  const isNearlyAll = (some: number[]) => some.filter((i) => placed.has(i)).length >= some.length * NEARLY_ALL;
  // New ones in a wrong place can make the old ones seem wrong.
  return isNearlyAll(read.filter((i) => i >= pictures)) && isNearlyAll(solved.cameras.map(({ picture }) => picture));
}
