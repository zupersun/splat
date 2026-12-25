// What the first screen offers to do with the scans that are on the phone.

import { isCurrent, madeFrom } from '../build/version';
import type { KeptScan } from '../store/lastScans';
import { isFinished } from '../store/lastScans';
import { hasRoom, MAX_FRAMES, MIN_FRAMES } from './limits';

export interface Offer {
  id: number;
  pictures: number;
  /** `film` goes on filming it, `open` shows or builds the object. */
  does: 'film' | 'open' | 'delete';
  label: string;
}

/** `kept` has the newest first. */
export function offersFor(kept: KeptScan[]): Offer[] {
  const unfinished = kept.filter((scan) => !isFinished(scan));
  return kept.flatMap((scan) => {
    const { id, pictures, progress } = scan;
    const offers: Offer[] = [];
    const add = (does: Offer['does'], label: string) => offers.push({ id, pictures, does, label });
    if (isFinished(scan)) {
      const isWaiting = !progress.result || (!isCurrent(progress, pictures) && madeFrom(progress.result) < pictures);
      add('open', isWaiting ? 'Finish last object' : isCurrent(progress, pictures) ? 'Open last object' : 'Build last object again');
      if (isWaiting && progress.tap && hasRoom(pictures)) add('film', 'Film more of last object');
      add('delete', 'Delete last object');
      return offers;
    }
    const name = scan === unfinished[0] ? 'last scan' : 'the scan before that';
    if (scan === unfinished[0] && progress.tap && pictures < MAX_FRAMES) add('film', `Continue ${name}`);
    if (pictures >= MIN_FRAMES) add('open', `Finish ${name}`);
    add('delete', `Delete ${name}`);
    return offers;
  });
}
