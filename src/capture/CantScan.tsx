import { useState, useSyncExternalStore } from 'react';
import { inChrome, type Obstacle } from '../device/obstacle';
import { turnedBack, watchTurns } from '../device/upright';
import { address } from '../address';
import { DotCode } from './DotCode';
import { Close, Lower, Sign } from './Lower';
import { WayOut } from './WayOut';
import './scan.css';

/** Instead of the scan, on a device that cannot do it. Nothing was asked before this, and nothing was fetched. */
export function CantScan({ why, onBack }: { why: Obstacle; onBack(): void }) {
  const back = useSyncExternalStore(watchTurns, turnedBack);
  const [isLeaving, setLeaving] = useState(false);
  const isComputer = why === 'computer';
  return (
    <main className="stage">
      <div className="upright" data-back={back || undefined} data-leaving={isLeaving || undefined}>
        {isComputer ? <OnPhone isLeaving={isLeaving} onGone={onBack} /> : <Words why={why} />}
        <Close label="Back" onClick={isComputer ? () => setLeaving(true) : onBack} />
      </div>
    </main>
  );
}

function Words({ why }: { why: Exclude<Obstacle, 'computer'> }) {
  switch (why) {
    case 'iphone':
    case 'ipad':
      return (
        <>
          <Sign of="update" />
          {why === 'iphone' ? <Lower title="Update your iPhone" more="Scanning needs iOS 26, on iPhone 11 or newer" /> : <Lower title="Update your iPad" more="Scanning needs iPadOS 26" />}
        </>
      );
    case 'browser':
      return (
        <>
          <Sign of="chrome" />
          <Lower title="Open in Chrome" more="This browser can’t scan yet">
            <WayOut to={inChrome(location.href)} label="Open Chrome" />
          </Lower>
        </>
      );
    case 'phone':
      return (
        <>
          <Sign of="phone" />
          <Lower title="This phone can’t scan yet" more="Open this page on a newer phone">
            <WayOut />
          </Lower>
        </>
      );
  }
}

function OnPhone(leaving: { isLeaving: boolean; onGone(): void }) {
  return (
    <div className="on-phone">
      <DotCode address={`${location.origin}${address('/scan')}`} {...leaving} />
      <p className="lower-title">Continue on your phone</p>
    </div>
  );
}
