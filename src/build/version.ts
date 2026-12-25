import type { Tap } from '../cutout/cutOutObject';
import type { BuildProgress } from '../store/scanStore';
import type { BuiltSplat } from './buildScan';

/** Change this when the steps change, so that scans saved by an older version are built again from their pictures. */
export const BUILD_VERSION = 26;

/** Under which outlines are saved, so that those of an earlier tap or version are not taken for new ones. */
export const outlinesOf = ({ picture, at }: Tap) => `${BUILD_VERSION}/${picture}/${at ?? ''}`;

/** How many pictures there were when this object was made. */
export const madeFrom = (result: unknown): number => (result as Partial<BuiltSplat>).stats?.pictures ?? Infinity;

/** Whether there is an object to show as it is, for a scan with so many pictures. */
export const isCurrent = ({ result, version, asIs }: BuildProgress, pictures: number): boolean =>
  result !== undefined && (asIs === pictures || (version === BUILD_VERSION && madeFrom(result) >= pictures));
