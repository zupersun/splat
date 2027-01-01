// Which scans stay on the phone: the newest one, the newest with enough pictures
// to build, and the last finished object. So nobody loses an object to a new
// scan that comes to nothing. Once the new one is finished, the others go.

import type { BuildProgress, ScanStore } from './scanStore';

export interface KeptScan {
  id: number;
  pictures: number;
  progress: BuildProgress;
}

/**
 * Removes the rest. The newest comes first. `enough` is how many pictures a build
 * needs. Only for the tab whose turn it is (oneTab.ts).
 */
export async function tidyScans(store: ScanStore, enough: number): Promise<KeptScan[]> {
  const all: KeptScan[] = [];
  for (const { id } of await store.scans()) all.unshift({ id, pictures: await store.countFrames(id), progress: await store.progress(id) });
  const newest = [all.find(({ pictures }) => pictures > 0), all.find(({ pictures }) => pictures >= enough), all.find(isFinished)];
  const kept = all.filter((scan) => newest.includes(scan));
  await store.remove(all.filter((scan) => !kept.includes(scan)).map(({ id }) => id));
  return kept;
}

/** Also while its object is being made again. */
export const isFinished = ({ progress: { result, before } }: KeptScan): boolean => (result ?? before?.result) !== undefined;

/** Whether filming never came to its end. Then it can be gone on with, where the room has not changed. */
export const wasInterrupted = ({ progress }: KeptScan): boolean => progress.isFilming === true && progress.tap !== undefined && progress.result === undefined;

/** The finished object that opening the scan page shows. None when it would show a newer scan that has yet to become one. */
export async function lastObject(store: ScanStore): Promise<number | undefined> {
  for (const { id } of (await store.scans()).reverse()) {
    const pictures = await store.countFrames(id);
    if (pictures) return isFinished({ id, pictures, progress: await store.progress(id) }) ? id : undefined;
  }
  return undefined;
}
