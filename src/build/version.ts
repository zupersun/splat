import type { Tap } from '../cutout/cutOutObject';
import type { BuildProgress } from '../store/scanStore';
import type { BuiltSplat } from './buildScan';

/** Change this when the steps change, so that nothing an older version worked out halfway is mixed with it. */
export const BUILD_VERSION = 63;

/** Under which outlines are saved, so that those of an earlier tap or version are not taken for new ones. */
export const outlinesOf = ({ picture, at }: Tap) => `${BUILD_VERSION}/${picture}/${at ?? ''}`;

/** How many pictures there were when this object was made. */
export const madeFrom = (result: unknown): number => (result as Partial<BuiltSplat>).stats?.pictures ?? Infinity;

/** Whether there is an object to show as it is, for a scan with so many pictures. It does not matter which version made it: nobody should wait minutes for what was finished. */
export const isCurrent = ({ result, asIs }: BuildProgress, pictures: number): boolean =>
  result !== undefined && (asIs === pictures || madeFrom(result) >= pictures);
