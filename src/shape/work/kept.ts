// What a build found out about the pictures of a scan, kept in storage for when
// the person films more of the same object. Then only the new pictures have to
// be read and compared, and their cameras found by those that are known. Kept in
// storage rather than in memory, because the shape is made in between.

import { BUILD_VERSION } from '../../build/version';
import { ScanStore } from '../../store/scanStore';
import type { SolvedScan } from '../cameras/cameras';
import type { PictureFeatures } from '../cameras/features';
import type { Outline } from '../shot';

export interface KeptPicture {
  /** Of the page that found it. */
  version: number;
  /** What was found out about this picture and others only holds for exactly this reading. */
  id: number;
  /** What it was read with. */
  outline: Outline | null;
  solvePixels: number;
  features: PictureFeatures;
}

export interface KeptPairs {
  version: number;
  /** Of the readings, by number of the picture. Those that were not looked at are missing. */
  ids: (number | undefined)[];
  /** See PictureWork. */
  matches: Map<number, Int32Array>;
  checked: Map<number, Int32Array | null>;
  /** Numbers of the features that look alike: one of each, and so on. */
  compared: Map<string, Int32Array>;
  /** The cameras, as the room alone tells them. */
  solved: SolvedScan;
}

export interface Keeper {
  picture(index: number): Promise<KeptPicture | undefined>;
  pairs(): Promise<KeptPairs | undefined>;
  savePicture(index: number, kept: Omit<KeptPicture, 'version'>): Promise<void>;
  savePairs(kept: Omit<KeptPairs, 'version'>): Promise<void>;
}

/** Without room in storage, or with something of an older page in it, the build does everything anew. */
export function keeperOf(scanId: number): Keeper {
  const store = ScanStore.open();
  store.catch(() => {}); // Heard of whenever something is asked for.
  const current = <T extends { version: number }>(kept: T | undefined) => (kept?.version === BUILD_VERSION ? kept : undefined);
  return {
    picture: async (index) => current(await (await store).reading(scanId, index)),
    pairs: async () => current(await (await store).pairs(scanId)),
    savePicture: async (index, kept) => (await store).saveReading(scanId, index, { version: BUILD_VERSION, ...kept }),
    savePairs: async (kept) => (await store).savePairs(scanId, { version: BUILD_VERSION, ...kept }),
  };
}
