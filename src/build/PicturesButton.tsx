import { useState } from 'react';
import { sendPictures } from '../phoneLog';
import { framesToZip } from '../store/exportFrames';
import type { ScanStore } from '../store/scanStore';
import type { SolvedObject } from '../shape/fromScan';

interface Props {
  store: ScanStore;
  scanId: number;
  className?: string;
}

/** A development aid, not for launch: gets a scan's pictures onto the computer that serves the page. */
export function PicturesButton({ store, scanId, className }: Props) {
  const [label, setLabel] = useState('Send pictures to my Mac');

  const run = async () => {
    const { tap, solved } = await store.progress(scanId);
    const { outlines: _, features: __, ...cameras } = (solved ?? {}) as Partial<SolvedObject>;
    const zip = await framesToZip(await store.frames(scanId), { tap, ...cameras });
    setLabel('Sending…');
    await sendPictures(zip);
    setLabel('Sent to your Mac');
  };

  return (
    <button className={className} onClick={() => run().catch(() => setLabel('That did not work. Tap to try again'))}>
      {label}
    </button>
  );
}
